"""Credenciales de jornada y alcance de acceso por vehículo."""

import base64
import hashlib
import secrets
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from cryptography.fernet import Fernet
from sqlalchemy import select

from backend.app.core.config import settings
from backend.app.core.errores import ErrorAccesoDenegado, ErrorNoEncontrado
from backend.app.core.seguridad import hash_contrasena
from backend.app.datos.modelos import (
    ParadaRuta,
    Planificacion,
    Rol,
    Ruta,
    Usuario,
    Vehiculo,
)
from backend.app.negocio.registro_auditoria import registrar_auditoria

LIMA = ZoneInfo("America/Lima")


def generar_pin_diario() -> str:
    """Genera un PIN decimal de cuatro dígitos, conservando ceros iniciales."""
    return f"{secrets.randbelow(10_000):04d}"


def pin_reparto_es_valido(clave_cifrada: str | None) -> bool:
    """Indica si la clave persistida corresponde al PIN operativo actual.

    También permite sustituir credenciales heredadas, que antes eran claves
    alfanuméricas, sin exigir que Distribución las renueve una por una.
    """
    if not clave_cifrada:
        return False
    try:
        clave = cifrador().decrypt(clave_cifrada.encode()).decode()
    except Exception:
        return False
    return len(clave) == 4 and clave.isdecimal()


def cifrador():
    return Fernet(
        base64.urlsafe_b64encode(hashlib.sha256(settings.JWT_SECRET.encode()).digest())
    )


async def asegurar_accesos(db, fecha, actor_id=None, regenerar_vehiculo=None):
    # Serializa la rotación entre peticiones y el proceso periódico.
    from sqlalchemy import text

    await db.execute(text("SELECT pg_advisory_xact_lock(640013)"))
    vehiculos = (
        (
            await db.execute(
                select(Vehiculo)
                .join(Ruta, Ruta.id_vehiculo == Vehiculo.id_vehiculo)
                .join(
                    Planificacion,
                    Ruta.id_planificacion == Planificacion.id_planificacion,
                )
                .where(
                    Planificacion.fecha_operacion == fecha,
                    Planificacion.estado == "CONFIRMADA",
                    Ruta.estado != "CANCELADA",
                    Vehiculo.activo == True,
                )
                .distinct()
            )
        )
        .scalars()
        .all()
    )
    rol = (
        (await db.execute(select(Rol).where(Rol.nombre == "REPARTIDOR")))
        .scalars()
        .one()
    )
    now = datetime.now(LIMA)
    # Cada vehículo tiene una sola credencial persistida. Solo la jornada
    # vigente puede rotarla.
    if fecha != now.date():
        return vehiculos
    hasta = datetime.combine(fecha + timedelta(days=1), time.min, LIMA)

    # La jornada usa un único PIN: la placa identifica al repartidor y el PIN
    # diario habilita el acceso. Si hay claves antiguas, faltantes o distintas,
    # se rota toda la jornada en una sola operación.
    vehiculo_ids = [v.id_vehiculo for v in vehiculos]
    usuarios = (
        (
            await db.execute(
                select(Usuario).where(Usuario.id_vehiculo.in_(vehiculo_ids))
            )
        )
        .scalars()
        .all()
        if vehiculo_ids
        else []
    )
    usuarios_por_vehiculo = {u.id_vehiculo: u for u in usuarios}
    pines_validos = []
    requiere_rotacion = regenerar_vehiculo is not None
    for v in vehiculos:
        u = usuarios_por_vehiculo.get(v.id_vehiculo)
        if (
            not u
            or not u.clave_vigente_hasta
            or u.clave_vigente_hasta <= now
            or u.fecha_reparto != fecha
            or not pin_reparto_es_valido(u.clave_cifrada)
        ):
            requiere_rotacion = True
            continue
        pines_validos.append(cifrador().decrypt(u.clave_cifrada.encode()).decode())

    if len(set(pines_validos)) != 1:
        requiere_rotacion = True
    pin_jornada = generar_pin_diario() if requiere_rotacion else pines_validos[0]

    for v in vehiculos:
        u = usuarios_por_vehiculo.get(v.id_vehiculo)
        if not u:
            u = Usuario(
                id_rol=rol.id_rol,
                nombres=f"Reparto {v.placa}",
                apellidos="",
                correo=f"vehiculo-{v.id_vehiculo}@reparto.siprd.invalid",
                nombre_usuario=v.placa.upper(),
                id_vehiculo=v.id_vehiculo,
                password_hash="",
                version_sesion=1,
            )
            db.add(u)
        if requiere_rotacion:
            # PIN operativo común de cuatro dígitos. La vigencia llega hasta
            # medianoche de Lima y su renovación invalida las sesiones previas.
            u.password_hash = hash_contrasena(pin_jornada)
            u.clave_cifrada = cifrador().encrypt(pin_jornada.encode()).decode()
            u.clave_vigente_hasta = hasta
            u.fecha_reparto = fecha
            u.activo = True
            u.version_sesion = (u.version_sesion or 0) + 1
            await db.flush()
            await registrar_auditoria(
                db,
                "ACTUALIZAR",
                "acceso_reparto",
                u.id_usuario,
                valores_despues={
                    "evento": "PIN_JORNADA_GENERADO",
                    "placa": v.placa,
                    "fecha_reparto": fecha.isoformat(),
                    "vigente_hasta": hasta.isoformat(),
                },
                usuario_id=actor_id,
            )
    return vehiculos


async def autorizar_ruta(db, ruta_id, usuario):
    ruta = await db.get(Ruta, ruta_id)
    if not ruta:
        raise ErrorNoEncontrado("Ruta", ruta_id)
    if usuario["rol"] == "REPARTIDOR":
        plan = await db.get(Planificacion, ruta.id_planificacion)
        if (
            ruta.id_vehiculo != usuario.get("id_vehiculo")
            or plan.estado not in ("CONFIRMADA", "REPLANIFICADA")
            or plan.fecha_operacion != usuario.get("fecha_reparto")
            or ruta.estado == "CANCELADA"
        ):
            raise ErrorAccesoDenegado("La ruta no pertenece a su vehículo y jornada.")
    return ruta


async def autorizar_parada(db, parada_id, usuario):
    parada = await db.get(ParadaRuta, parada_id)
    if not parada:
        raise ErrorNoEncontrado("Parada", parada_id)
    await autorizar_ruta(db, parada.id_ruta, usuario)
    if parada.estado == "CANCELADA":
        raise ErrorAccesoDenegado(
            "La parada fue cancelada por una nueva planificación."
        )
    return parada
