from datetime import datetime

from sqlalchemy import select

from backend.app.core.errores import ErrorNoEncontrado
from backend.app.datos.modelos import Usuario, Vehiculo
from backend.app.negocio.accesos_jornada import LIMA, asegurar_accesos, cifrador
from backend.app.negocio.registro_auditoria import registrar_auditoria


async def generar(fecha, db, usuario):
    vs = await asegurar_accesos(db, fecha, int(usuario["sub"]))
    await db.commit()
    return {"vehiculos": len(vs), "mensaje": "Claves de jornada disponibles"}


async def listar(fecha, response, db, usuario):
    response.headers["Cache-Control"] = "no-store"
    if fecha == datetime.now(LIMA).date():
        await asegurar_accesos(db, fecha, int(usuario["sub"]))
        await db.commit()
    filas = (
        await db.execute(
            select(Usuario, Vehiculo)
            .join(Vehiculo, Usuario.id_vehiculo == Vehiculo.id_vehiculo)
            .where(Usuario.fecha_reparto == fecha)
            .order_by(Vehiculo.placa)
        )
    ).all()
    return [
        {
            "id": u.id_usuario,
            "id_vehiculo": v.id_vehiculo,
            "placa": v.placa,
            "usuario": u.usuario,
            "vigente_hasta": u.clave_vigente_hasta,
            "activo": u.activo and bool(u.clave_vigente_hasta) and u.clave_vigente_hasta > datetime.now(LIMA),
        }
        for u, v in filas
    ]


async def consultar_clave(usuario_id, response, db, usuario):
    u = await db.get(Usuario, usuario_id)
    if not u or not u.id_vehiculo or not u.clave_cifrada:
        raise ErrorNoEncontrado("Acceso de reparto", usuario_id)
    response.headers["Cache-Control"] = "no-store"
    await registrar_auditoria(
        db,
        "ACTUALIZAR",
        "acceso_reparto",
        u.id_usuario,
        valores_despues={"evento": "CLAVE_CONSULTADA"},
        usuario_id=usuario["sub"],
    )
    await db.commit()
    return {"clave": cifrador().decrypt(u.clave_cifrada.encode()).decode()}


async def regenerar(usuario_id, db, usuario):
    u = await db.get(Usuario, usuario_id)
    if not u or not u.id_vehiculo:
        raise ErrorNoEncontrado("Acceso de reparto", usuario_id)
    await asegurar_accesos(db, u.fecha_reparto, int(usuario["sub"]), u.id_vehiculo)
    await db.commit()
    return {"mensaje": "Clave regenerada; las sesiones anteriores quedan invalidadas"}
