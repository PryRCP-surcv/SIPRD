import os

from fastapi.responses import FileResponse
from sqlalchemy import select

from backend.app.core.config import settings
from backend.app.core.errores import ErrorReglaNegocio
from backend.app.core.tiempo import ahora
from backend.app.datos.modelos import (
    Cliente,
    Cobro,
    EvidenciaEntrega,
    Incidencia,
    ParadaRuta,
    Pedido,
    Planificacion,
    Ruta,
    Usuario,
    Vehiculo,
)
from backend.app.infraestructura.almacenamiento import guardar_archivo
from backend.app.negocio.accesos_jornada import autorizar_parada, autorizar_ruta
from backend.app.negocio.registro_auditoria import registrar_auditoria


async def resultados(fecha, db):
    paradas = (
        select(ParadaRuta, Pedido, Cliente, Ruta, Vehiculo.placa)
        .join(Pedido, Pedido.id_pedido == ParadaRuta.id_pedido)
        .join(Cliente, Cliente.id_cliente == Pedido.id_cliente)
        .join(Ruta, Ruta.id_ruta == ParadaRuta.id_ruta)
        .join(Vehiculo, Vehiculo.id_vehiculo == Ruta.id_vehiculo)
        .join(Planificacion, Planificacion.id_planificacion == Ruta.id_planificacion)
        .where(Planificacion.fecha_operacion == fecha,
               Planificacion.estado.in_(("CONFIRMADA", "REPLANIFICADA")))
        .order_by(Planificacion.numero_version.desc(), ParadaRuta.id_parada.desc())
    )
    filas = (await db.execute(paradas)).all()
    ids = [s.id_parada for s, *_ in filas]
    if not ids:
        return []
    incidencias = {}
    for incidencia, autor in await db.execute(
        select(Incidencia, Usuario)
        .outerjoin(Usuario, Usuario.id_usuario == Incidencia.id_usuario_registro)
        .where(Incidencia.id_parada.in_(ids), Incidencia.tipo != "VEHICULO_RETRASADO")
        .order_by(Incidencia.fecha_hora.desc(), Incidencia.id_incidencia.desc())
    ):
        incidencias.setdefault(incidencia.id_parada, []).append({
            "id": incidencia.id_incidencia, "motivo": incidencia.tipo,
            "observacion": incidencia.descripcion, "hora": incidencia.fecha_hora,
            "estado": incidencia.estado,
            "registrado_por": f"{autor.nombres} {autor.apellidos}".strip() if autor else None,
        })
    repartidores = {
        u.id_vehiculo: f"{u.nombres} {u.apellidos}".strip()
        for u in await db.scalars(select(Usuario).where(
            Usuario.id_vehiculo.in_({r.id_vehiculo for _, _, _, r, _ in filas})
        ))
    }
    por_pedido = {}
    reportes_por_pedido = {}
    for parada, pedido, cliente, ruta, placa in filas:
        reportes = incidencias.get(parada.id_parada, [])
        reportes_por_pedido.setdefault(parada.id_pedido, []).extend(reportes)
        incidencia = reportes[0] if reportes else None
        if parada.estado == "ATENDIDA":
            estado, prioridad = "ENTREGADA", 3
        elif parada.estado == "EN_CAMINO":
            estado, prioridad = "EN_CAMINO", 2
        elif incidencia:
            estado, prioridad = "FALLIDA", 2
        elif parada.estado != "CANCELADA" and ruta.estado != "CANCELADA":
            estado, prioridad = "SIN_RESULTADO", 1
        else:
            continue
        anterior = por_pedido.get(parada.id_pedido)
        if anterior and anterior[0] >= prioridad:
            continue
        por_pedido[parada.id_pedido] = (prioridad, {
            "pedido_id": parada.id_pedido, "pedido": pedido.codigo_externo,
            "cliente": cliente.razon_social, "direccion": cliente.direccion,
            "demostracion": pedido.origen == "DEMO_ZONAS", "importe": pedido.importe_total,
            "peso_kg": pedido.peso_kg, "volumen_m3": pedido.volumen_m3,
            "parada_id": parada.id_parada, "secuencia": parada.secuencia,
            "eta": parada.eta_estimada, "lat": pedido.latitud_entrega, "lon": pedido.longitud_entrega,
            "ruta_id": ruta.id_ruta, "plan_id": ruta.id_planificacion, "placa": placa,
            "zona": ruta.zona_operativa, "km": ruta.distancia_total_km,
            "duracion_min": ruta.tiempo_estimado_min,
            "repartidor": repartidores.get(ruta.id_vehiculo),
            "estado": estado,
            "hora": parada.hora_llegada_real if estado == "ENTREGADA"
                    else incidencia["hora"] if estado == "FALLIDA" else None,
            "motivo": incidencia["motivo"] if estado == "FALLIDA" else None,
            "observacion": incidencia["observacion"] if estado == "FALLIDA" else None,
            "registrado_por": incidencia["registrado_por"] if estado == "FALLIDA" else None,
        })
    resultado = [fila for _, fila in por_pedido.values()]
    for fila in resultado:
        fila["incidencias"] = sorted(reportes_por_pedido[fila["pedido_id"]],
                                     key=lambda reporte: (reporte["hora"], reporte["id"]), reverse=True)
    return sorted(resultado, key=lambda fila: (fila["ruta_id"], fila["secuencia"]))


async def alertas_entrega(fecha, db):
    consulta = (
        select(Incidencia.id_incidencia.label("id"), ParadaRuta.id_pedido.label("pedido_id"),
               Pedido.codigo_externo.label("pedido"), Incidencia.tipo.label("motivo"),
               Incidencia.descripcion.label("observacion"), Incidencia.fecha_hora.label("hora"))
        .join(ParadaRuta, ParadaRuta.id_parada == Incidencia.id_parada)
        .join(Pedido, Pedido.id_pedido == ParadaRuta.id_pedido)
        .join(Ruta, Ruta.id_ruta == ParadaRuta.id_ruta)
        .join(Planificacion, Planificacion.id_planificacion == Ruta.id_planificacion)
        .where(Planificacion.fecha_operacion == fecha,
               Planificacion.estado.in_(("CONFIRMADA", "REPLANIFICADA")),
               Incidencia.tipo != "VEHICULO_RETRASADO")
        .order_by(Incidencia.fecha_hora.desc(), Incidencia.id_incidencia.desc())
        .limit(50)
    )
    return [dict(fila) for fila in (await db.execute(consulta)).mappings()]


async def mis_rutas(db, usuario):
    q = (
        select(Ruta)
        .join(Planificacion, Ruta.id_planificacion == Planificacion.id_planificacion)
        .where(
            Ruta.id_vehiculo == usuario["id_vehiculo"],
            Planificacion.fecha_operacion == usuario["fecha_reparto"],
            Planificacion.estado.in_(["CONFIRMADA", "REPLANIFICADA"]),
            Ruta.estado != "CANCELADA",
        )
    )
    return [
        await obtener_ruta(r.id_ruta, db, usuario)
        for r in (await db.execute(q)).scalars()
    ]


async def obtener_ruta(ruta_id, db, usuario):
    r = await autorizar_ruta(db, ruta_id, usuario)
    v = await db.get(Vehiculo, r.id_vehiculo)
    stops = (
        await db.execute(
            select(ParadaRuta, Pedido, Cliente)
            .join(Pedido, ParadaRuta.id_pedido == Pedido.id_pedido)
            .join(Cliente, Pedido.id_cliente == Cliente.id_cliente)
            .where(ParadaRuta.id_ruta == ruta_id, ParadaRuta.estado != "CANCELADA")
            .order_by(ParadaRuta.secuencia)
        )
    ).all()
    ids = [s.id_parada for s, p, c in stops]
    pagos = {}
    fotos = {}
    for pago in (
        await db.execute(select(Cobro).where(Cobro.id_parada.in_(ids)))
    ).scalars():
        pagos.setdefault(pago.id_parada, []).append(pago)
    for foto in (
        await db.execute(
            select(EvidenciaEntrega).where(EvidenciaEntrega.id_parada.in_(ids))
        )
    ).scalars():
        fotos.setdefault(foto.id_parada, []).append(foto)
    data = []
    for s, p, c in stops:
        cobros = pagos.get(s.id_parada, [])
        evidencias = fotos.get(s.id_parada, [])
        validado = sum(float(c.monto) for c in cobros if c.estado == "CONFORME")
        data.append(
            {
                "id": s.id_parada,
                "pedido_id": p.id_pedido,
                "pedido": p.codigo_externo,
                "cliente": c.razon_social,
                "direccion": c.direccion,
                "lat": p.latitud_entrega,
                "lon": p.longitud_entrega,
                "estado": s.estado,
                "secuencia": s.secuencia,
                "eta": s.eta_estimada,
                "importe": float(p.importe_total),
                "validado": validado,
                "porcentaje": min(
                    100, round(100 * validado / float(p.importe_total), 1)
                )
                if p.importe_total
                else 100,
                "cierre_financiero": p.cierre_financiero,
                "evidencias": len(evidencias),
                "cobros": [
                    {
                        "id": c.id_cobro,
                        "monto": float(c.monto),
                        "medio_pago": c.medio_pago,
                        "numero_operacion": c.numero_operacion,
                        "estado": c.estado,
                        "observacion": c.observacion,
                        "tiene_comprobante": bool(c.url_comprobante),
                    }
                    for c in cobros
                ],
            }
        )
    return {
        "ruta_id": r.id_ruta,
        "vehiculo": v.placa,
        "zona": r.zona_operativa,
        "estado": r.estado,
        "duracion_min": r.tiempo_estimado_min,
        "paradas": data,
    }


async def evidencia(parada_id, archivo, descripcion, db, usuario):
    s = await autorizar_parada(db, parada_id, usuario)
    p = (
        (
            await db.execute(
                select(Pedido).where(Pedido.id_pedido == s.id_pedido).with_for_update()
            )
        )
        .scalars()
        .one()
    )
    if p.cierre_financiero:
        raise ErrorReglaNegocio("PEDIDO_CERRADO", "El pedido está cerrado.")
    if archivo.content_type not in ("image/jpeg", "image/png", "image/webp"):
        raise ErrorReglaNegocio(
            "FOTO_REQUERIDA", "La evidencia de entrega debe ser una fotografía."
        )
    info = await guardar_archivo(archivo, "evidencias")
    e = EvidenciaEntrega(
        id_parada=parada_id,
        url_archivo=info["clave_archivo"],
        nombre_archivo=info["nombre_original"],
        tipo_mime=info["tipo_mime"],
        descripcion=descripcion[:500],
        id_usuario_registro=int(usuario["sub"]),
    )
    db.add(e)
    s.estado = "ATENDIDA"
    s.hora_llegada_real = ahora()
    p.estado = "ENTREGADO"
    await db.flush()
    await registrar_auditoria(
        db,
        "CREAR",
        "evidencia_entrega",
        e.id_evidencia,
        valores_despues={"parada": parada_id},
        usuario_id=usuario["sub"],
    )
    await db.commit()
    return {
        "mensaje": "Entrega registrada. El cierre financiero requiere validación de Tesorería."
    }


async def listar_evidencias(parada_id, db, usuario):
    """Evidencias físicas visibles para Distribución, no para Tesorería."""
    await autorizar_parada(db, parada_id, usuario)
    evidencias = (
        await db.execute(
            select(EvidenciaEntrega)
            .where(EvidenciaEntrega.id_parada == parada_id)
            .order_by(EvidenciaEntrega.fecha_registro.desc())
        )
    ).scalars().all()
    return [
        {
            "id": e.id_evidencia,
            "nombre": e.nombre_archivo,
            "tipo": e.tipo_mime,
            "descripcion": e.descripcion,
            "fecha": e.fecha_registro,
        }
        for e in evidencias
    ]


async def ver_archivo_evidencia(evidencia_id, db, usuario):
    evidencia = await db.get(EvidenciaEntrega, evidencia_id)
    if not evidencia:
        raise ErrorReglaNegocio("EVIDENCIA_NO_ENCONTRADA", "La evidencia no existe.")
    await autorizar_parada(db, evidencia.id_parada, usuario)
    base = os.path.abspath(settings.UPLOAD_DIR)
    archivo = os.path.abspath(os.path.join(base, evidencia.url_archivo))
    if not archivo.startswith(base + os.sep) or not os.path.isfile(archivo):
        raise ErrorReglaNegocio("ARCHIVO_NO_DISPONIBLE", "El archivo de evidencia no está disponible.")
    return FileResponse(archivo, media_type=evidencia.tipo_mime, filename=evidencia.nombre_archivo)


async def incidencia(parada_id, tipo, descripcion, db, usuario):
    s = await autorizar_parada(db, parada_id, usuario)
    if s.estado in ("ATENDIDA", "CANCELADA"):
        raise ErrorReglaNegocio(
            "PARADA_NO_EDITABLE", "La parada ya fue atendida o cancelada."
        )
    if tipo not in (
        "CLIENTE_CERRADO",
        "CLIENTE_NO_RECIBE",
        "DIRECCION_INCORRECTA",
        "PEDIDO_RECHAZADO",
        "VEHICULO_RETRASADO",
        "OTRO",
    ):
        raise ErrorReglaNegocio("TIPO_INVALIDO", "Tipo de incidencia no permitido.")
    if not descripcion.strip() or len(descripcion) > 1000:
        raise ErrorReglaNegocio(
            "DESCRIPCION_INVALIDA", "Indique una descripción de hasta 1000 caracteres."
        )
    i = Incidencia(
        id_parada=parada_id,
        tipo=tipo,
        descripcion=descripcion,
        estado="ABIERTA",
        id_usuario_registro=int(usuario["sub"]),
    )
    db.add(i)
    s.estado = "NO_ATENDIDA"
    await db.flush()
    await registrar_auditoria(
        db, "CREAR", "incidencia", i.id_incidencia, usuario_id=usuario["sub"]
    )
    await db.commit()
    return {"mensaje": "Incidencia registrada para Distribución"}
