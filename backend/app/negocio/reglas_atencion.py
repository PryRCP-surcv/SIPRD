from sqlalchemy import select

from backend.app.core.errores import ErrorNoEncontrado
from backend.app.datos.modelos import Cliente, RestriccionCliente
from backend.app.negocio.registro_auditoria import registrar_auditoria


async def todas(db, usuario):
    return [
        datos(r)
        for r in (
            await db.execute(
                select(RestriccionCliente).where(RestriccionCliente.activo == True)
            )
        ).scalars()
    ]


async def disponibilidad(cliente_id, req, db, usuario):
    if not await db.get(Cliente, cliente_id):
        raise ErrorNoEncontrado("Cliente", cliente_id)
    anteriores = (
        (
            await db.execute(
                select(RestriccionCliente).where(
                    RestriccionCliente.id_cliente == cliente_id,
                    RestriccionCliente.activo == True,
                    RestriccionCliente.tipo_restriccion != "PRIORIDAD",
                    RestriccionCliente.fecha_especifica == req.fecha_especifica,
                )
            )
        )
        .scalars()
        .all()
    )
    for r in anteriores:
        r.activo = False
        await registrar_auditoria(
            db,
            "DESACTIVAR",
            "restriccion_cliente",
            r.id_restriccion,
            usuario_id=usuario["sub"],
        )
    dias = [None] if req.dias is None else [7 if d == 0 else d for d in req.dias]
    # Todos los días sin horario no requieren una restricción positiva.
    if (
        req.dias is not None
        or req.hora_inicio
        or req.fecha_especifica
        or req.tipo_restriccion == "NO_RECIBE"
    ):
        for d in dias:
            r = RestriccionCliente(
                id_cliente=cliente_id,
                tipo_restriccion=req.tipo_restriccion,
                dia_semana=d,
                fecha_especifica=req.fecha_especifica,
                hora_inicio=req.hora_inicio,
                hora_fin=req.hora_fin,
                observacion="Disponibilidad registrada desde SIPRD",
            )
            db.add(r)
            await db.flush()
            await registrar_auditoria(
                db,
                "CREAR",
                "restriccion_cliente",
                r.id_restriccion,
                usuario_id=usuario["sub"],
            )
    await db.commit()
    return {"mensaje": "Disponibilidad guardada"}


def datos(r):
    return {
        k: getattr(r, k)
        for k in [
            "id_restriccion",
            "id_cliente",
            "tipo_restriccion",
            "dia_semana",
            "fecha_especifica",
            "hora_inicio",
            "hora_fin",
            "observacion",
            "activo",
        ]
    }


async def listar(cliente_id, db, usuario):
    return [
        datos(r)
        for r in (
            await db.execute(
                select(RestriccionCliente)
                .where(RestriccionCliente.id_cliente == cliente_id)
                .order_by(RestriccionCliente.id_restriccion)
            )
        ).scalars()
    ]


async def crear(cliente_id, req, db, usuario):
    if not await db.get(Cliente, cliente_id):
        raise ErrorNoEncontrado("Cliente", cliente_id)
    r = RestriccionCliente(id_cliente=cliente_id, **req.model_dump())
    db.add(r)
    await db.flush()
    await registrar_auditoria(
        db, "CREAR", "restriccion_cliente", r.id_restriccion, usuario_id=usuario["sub"]
    )
    await db.commit()
    return datos(r)


async def actualizar(restriccion_id, req, db, usuario):
    r = await db.get(RestriccionCliente, restriccion_id)
    if not r:
        raise ErrorNoEncontrado("Restricción", restriccion_id)
    for k, v in req.model_dump().items():
        setattr(r, k, v)
    await registrar_auditoria(
        db,
        "ACTUALIZAR",
        "restriccion_cliente",
        r.id_restriccion,
        usuario_id=usuario["sub"],
    )
    await db.commit()
    return datos(r)


async def desactivar(restriccion_id, db, usuario):
    r = await db.get(RestriccionCliente, restriccion_id)
    if not r:
        raise ErrorNoEncontrado("Restricción", restriccion_id)
    r.activo = False
    await registrar_auditoria(
        db,
        "DESACTIVAR",
        "restriccion_cliente",
        r.id_restriccion,
        usuario_id=usuario["sub"],
    )
    await db.commit()
    return datos(r)
