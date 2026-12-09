from sqlalchemy import select

from backend.app.core.errores import ErrorNoEncontrado
from backend.app.datos.modelos import Incidencia
from backend.app.negocio.registro_auditoria import registrar_auditoria


async def listar(estado, db, usuario):
    q = select(Incidencia)
    if estado:
        q = q.where(Incidencia.estado == estado.upper())
    return [
        {
            "id": i.id_incidencia,
            "parada_id": i.id_parada,
            "tipo": i.tipo,
            "descripcion": i.descripcion,
            "estado": i.estado,
            "fecha_hora": i.fecha_hora,
        }
        for i in (await db.execute(q)).scalars()
    ]


async def actualizar(incidencia_id, req, db, usuario):
    i = await db.get(Incidencia, incidencia_id)
    if not i:
        raise ErrorNoEncontrado("Incidencia", incidencia_id)
    i.estado = req.estado.upper()
    await registrar_auditoria(
        db,
        "ACTUALIZAR",
        "incidencia",
        incidencia_id,
        valores_despues={"estado": i.estado},
        usuario_id=usuario["sub"],
    )
    await db.commit()
    return {"mensaje": "Incidencia actualizada"}
