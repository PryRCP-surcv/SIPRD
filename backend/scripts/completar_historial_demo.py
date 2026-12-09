"""Completa exclusivamente el historial sintético de jornadas anteriores."""

import argparse
import asyncio
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from sqlalchemy import func, select, text
from sqlalchemy.orm import aliased

from backend.app.core.config import settings
from backend.app.datos.db import AsyncSessionLocal, engine
from backend.app.datos.modelos import (
    Cliente, Cobro, EvidenciaEntrega, Incidencia, ParadaRuta, Pedido,
    Planificacion, Ruta, Usuario, Vehiculo,
)
from backend.app.negocio.planificacion import hora_eta
from backend.app.negocio.reglas_planificacion import DEPOSITO, punto_pedido, vehiculo_motor
from backend.app.datos.repositorios.planificacion import restricciones_de_clientes
from motor.motor.modelos import InstanciaVRP
from motor.motor.zonas import optimizar_zonas

LIMA = ZoneInfo("America/Lima")
ORIGEN = "DEMO_ZONAS"
ARCHIVO = "evidencias/demo-entrega-recreada.png"
ESTADOS_PLAN = ("CONFIRMADA", "REPLANIFICADA")


async def pedidos_demo(db, dia, referencia):
    candidatos = (await db.execute(
        select(Pedido, Cliente).join(Cliente, Pedido.id_cliente == Cliente.id_cliente)
        .where(Pedido.origen == ORIGEN, Pedido.fecha_programada == dia)
        .order_by(Pedido.codigo_externo)
    )).all()
    if candidatos:
        return candidatos
    for src, cliente in referencia:
        pedido = Pedido(
            codigo_externo=f"DEMO-HIST-{src.id_cliente}-{dia}",
            id_cliente=src.id_cliente, fecha_pedido=hora_eta(dia, "07:00"),
            fecha_programada=dia, peso_kg=src.peso_kg, volumen_m3=src.volumen_m3,
            importe_total=src.importe_total, latitud_entrega=src.latitud_entrega,
            longitud_entrega=src.longitud_entrega, estado="PENDIENTE",
            habilitado_despacho=True, origen=ORIGEN,
        )
        db.add(pedido)
        candidatos.append((pedido, cliente))
    await db.flush()
    return candidatos


async def preparar_rutas(db, dia, referencia, flota, usuario):
    # Una jornada con rutas publicadas conserva sus asignaciones y versiones.
    existente = await db.scalar(select(Planificacion.id_planificacion).where(
        Planificacion.fecha_operacion == dia, Planificacion.estado.in_(ESTADOS_PLAN)
    ).limit(1))
    if existente:
        return 0
    candidatos = await pedidos_demo(db, dia, referencia)
    reglas = {}
    for regla in await restricciones_de_clientes(db, [p.id_cliente for p, _ in candidatos]):
        reglas.setdefault(regla.id_cliente, []).append(regla)
    puntos = []
    for pedido, cliente in candidatos:
        if pedido.estado == "PENDIENTE" and pedido.habilitado_despacho:
            punto, _ = await punto_pedido(db, pedido, cliente, dia, reglas.get(cliente.id_cliente, []))
            if punto:
                puntos.append(punto)
    if not puntos:
        return 0
    instancia = InstanciaVRP(fecha=dia.isoformat(), deposito=DEPOSITO, pedidos=puntos,
                            vehiculos=[vehiculo_motor(v) for v in flota])
    solucion = optimizar_zonas(instancia)
    if not solucion.rutas:
        return 0
    version = await db.scalar(select(func.max(Planificacion.numero_version)).where(
        Planificacion.fecha_operacion == dia
    ))
    confirmacion = hora_eta(dia, "07:15")
    plan = Planificacion(
        fecha_operacion=dia, numero_version=(version or 0) + 1, algoritmo=solucion.metodo,
        parametros={"demostracion_historica": True},
        resultado={**solucion.model_dump(), "fuente_distancias": "Estimación geográfica · demostración"},
        estado="CONFIRMADA", id_usuario_creador=usuario, id_usuario_confirmador=usuario,
        fecha_confirmacion=confirmacion, fecha_creacion=confirmacion,
    )
    db.add(plan)
    await db.flush()
    rutas = [Ruta(
        id_planificacion=plan.id_planificacion, id_vehiculo=int(r.vehiculo_id),
        zona_operativa=r.zona_operativa, distancia_total_km=r.distancia_total_km,
        tiempo_estimado_min=round(r.duracion_total_min), estado="CONFIRMADA",
    ) for r in solucion.rutas]
    db.add_all(rutas)
    await db.flush()
    db.add_all([
        ParadaRuta(id_ruta=ruta.id_ruta, id_pedido=int(parada.pedido_id),
                   secuencia=parada.secuencia, eta_estimada=hora_eta(dia, parada.inicio_atencion),
                   estado="PENDIENTE", tiempo_servicio_min=15)
        for ruta, propuesta in zip(rutas, solucion.rutas) for parada in propuesta.paradas
    ])
    await db.flush()
    return len(rutas)


async def completar_resultados(db, dia, repartidores):
    parada_cobro = aliased(ParadaRuta)
    pendientes = (await db.execute(
        select(ParadaRuta, Pedido, Ruta.id_vehiculo)
        .join(Pedido, Pedido.id_pedido == ParadaRuta.id_pedido)
        .join(Ruta, Ruta.id_ruta == ParadaRuta.id_ruta)
        .join(Planificacion, Planificacion.id_planificacion == Ruta.id_planificacion)
        .where(Planificacion.fecha_operacion == dia, Planificacion.estado == "CONFIRMADA",
               Ruta.estado != "CANCELADA", Pedido.origen == ORIGEN,
               Pedido.fecha_programada == dia, Pedido.cierre_financiero.is_(None),
               Pedido.estado.in_(("PENDIENTE", "PLANIFICADO")), ParadaRuta.estado == "PENDIENTE")
        .where(~select(Cobro.id_cobro).join(parada_cobro, Cobro.id_parada == parada_cobro.id_parada)
               .where(parada_cobro.id_pedido == Pedido.id_pedido).exists(),
               ~select(Incidencia.id_incidencia).where(Incidencia.id_parada == ParadaRuta.id_parada).exists(),
               ~select(EvidenciaEntrega.id_evidencia).where(
                   EvidenciaEntrega.id_parada == ParadaRuta.id_parada).exists())
        .order_by(Planificacion.numero_version.desc(), ParadaRuta.secuencia)
    )).all()
    exitosas = fallidas = 0
    vistos = set()
    motivos = [("CLIENTE_CERRADO", "local cerrado al llegar"),
               ("CLIENTE_NO_RECIBE", "responsable de recepción ausente")]
    for parada, pedido, vehiculo in pendientes:
        autor = repartidores.get(vehiculo)
        if not autor or pedido.id_pedido in vistos:
            continue
        vistos.add(pedido.id_pedido)
        hora = parada.eta_estimada or hora_eta(dia, "11:00")
        if parada.secuencia == 4 and (dia.day + vehiculo) % 2 == 0:
            motivo, nota = motivos[(dia.day + vehiculo) % 4 // 2]
            parada.estado = "NO_ATENDIDA"
            db.add(Incidencia(id_parada=parada.id_parada, tipo=motivo,
                              descripcion=f"Demostración · {nota}.", estado="ABIERTA",
                              id_usuario_registro=autor, fecha_hora=hora))
            fallidas += 1
        else:
            parada.estado = "ATENDIDA"
            parada.hora_llegada_real = hora
            pedido.estado = "ENTREGADO"
            db.add(EvidenciaEntrega(
                id_parada=parada.id_parada, url_archivo=ARCHIVO,
                nombre_archivo="entrega-demostracion.png", tipo_mime="image/png",
                descripcion="Evidencia de demostración · fotografía recreada",
                id_usuario_registro=autor, fecha_registro=hora,
            ))
            exitosas += 1
    return exitosas, fallidas


async def main(inicio, fin):
    if not inicio <= fin < datetime.now(LIMA).date():
        raise SystemExit("Seleccione exclusivamente jornadas pasadas.")
    if not (Path(settings.UPLOAD_DIR) / ARCHIVO).is_file():
        raise SystemExit("Falta la imagen de demostración en el almacén de evidencias.")
    try:
        async with AsyncSessionLocal() as db:
            await db.execute(text("SELECT pg_advisory_xact_lock(640014)"))
            usuario = await db.scalar(select(Usuario.id_usuario).where(Usuario.nombre_usuario == "demo.asistente"))
            flota = (await db.scalars(select(Vehiculo).where(
                Vehiculo.codigo_externo.like("DEMO6-V%"), Vehiculo.activo
            ).order_by(Vehiculo.placa))).all()
            repartidores = dict((await db.execute(select(Usuario.id_vehiculo, Usuario.id_usuario)
                .where(Usuario.id_vehiculo.in_([v.id_vehiculo for v in flota]), Usuario.activo))).all())
            referencia = (await db.execute(select(Pedido, Cliente).join(Cliente, Pedido.id_cliente == Cliente.id_cliente)
                .where(Pedido.origen == ORIGEN, Pedido.fecha_programada == date(2026, 11, 26))
                .order_by(Pedido.codigo_externo))).all()
            if not usuario or not referencia or len(flota) != 6 or len(repartidores) != 6:
                raise SystemExit("Faltan las cuentas, flota o pedidos sintéticos de referencia.")
            for offset in range((fin - inicio).days + 1):
                dia = inicio + timedelta(days=offset)
                rutas = await preparar_rutas(db, dia, referencia, flota, usuario)
                exitosas, fallidas = await completar_resultados(db, dia, repartidores)
                print(f"{dia} rutas nuevas={rutas}, éxitos nuevos={exitosas}, fallos nuevos={fallidas}", flush=True)
            await db.commit()
    finally:
        await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--desde", type=date.fromisoformat, required=True)
    parser.add_argument("--hasta", type=date.fromisoformat, required=True)
    args = parser.parse_args()
    asyncio.run(main(args.desde, args.hasta))
