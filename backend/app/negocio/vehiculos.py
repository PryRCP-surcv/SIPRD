from sqlalchemy import func, select

from backend.app.core.errores import ErrorNoEncontrado, ErrorReglaNegocio
from backend.app.datos.modelos import Vehiculo
from backend.app.negocio.registro_auditoria import registrar_auditoria


async def listar(disponibles, db, usuario):
    q = select(Vehiculo)
    if disponibles:
        q = q.where(Vehiculo.activo == True, Vehiculo.estado_operativo == "DISPONIBLE")
    return [
        {
            "id": v.id_vehiculo,
            "codigo_externo": v.codigo_externo,
            "placa": v.placa,
            "marca": v.marca,
            "modelo": v.modelo,
            "capacidad_kg": float(v.capacidad_kg),
            "capacidad_m3": float(v.capacidad_m3),
            "estado_operativo": v.estado_operativo,
            "activo": v.activo,
        }
        for v in (await db.execute(q)).scalars()
    ]


async def crear(req, db, usuario):
    if (
        (
            await db.execute(
                select(Vehiculo).where(
                    (func.upper(Vehiculo.placa) == req.placa.upper())
                    | (Vehiculo.codigo_externo == req.codigo_externo)
                )
            )
        )
        .scalars()
        .first()
    ):
        raise ErrorReglaNegocio("PLACA_DUPLICADA", "La placa ya existe.")
    v = Vehiculo(
        **{**req.model_dump(), "placa": req.placa.upper()},
    )
    db.add(v)
    await db.flush()
    await registrar_auditoria(
        db, "CREAR", "vehiculo", v.id_vehiculo, usuario_id=usuario["sub"]
    )
    await db.commit()
    return {"id": v.id_vehiculo, "mensaje": "Vehículo registrado"}


async def desactivar(vehiculo_id, db, usuario):
    v = await db.get(Vehiculo, vehiculo_id)
    if not v:
        raise ErrorNoEncontrado("Vehículo", vehiculo_id)
    v.activo = False
    v.estado_operativo = "INACTIVO"
    await registrar_auditoria(
        db, "DESACTIVAR", "vehiculo", vehiculo_id, usuario_id=usuario["sub"]
    )
    await db.commit()
    return {"mensaje": "Vehículo desactivado"}


async def actualizar(vehiculo_id, req, db, usuario):
    v = await db.get(Vehiculo, vehiculo_id)
    if not v:
        raise ErrorNoEncontrado("Vehículo", vehiculo_id)
    if (
        (
            await db.execute(
                select(Vehiculo).where(
                    Vehiculo.id_vehiculo != vehiculo_id,
                    (
                        (func.upper(Vehiculo.placa) == req.placa.upper())
                        | (Vehiculo.codigo_externo == req.codigo_externo)
                    ),
                )
            )
        )
        .scalars()
        .first()
    ):
        raise ErrorReglaNegocio("PLACA_DUPLICADA", "La placa o código ya existe.")
    from backend.app.datos.modelos import Usuario

    u = (
        (await db.execute(select(Usuario).where(Usuario.id_vehiculo == vehiculo_id)))
        .scalars()
        .first()
    )
    if u:
        u.nombre_usuario = req.placa.upper()
    for k, val in req.model_dump().items():
        setattr(v, k, val.upper() if k == "placa" else val)
    await registrar_auditoria(
        db, "ACTUALIZAR", "vehiculo", vehiculo_id, usuario_id=usuario["sub"]
    )
    await db.commit()
    return {"mensaje": "Vehículo actualizado"}
