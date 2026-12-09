from sqlalchemy import select

from backend.app.datos.modelos import Auditoria


async def listar(entidad, limite, db, usuario):
    q = select(Auditoria)
    if entidad:
        q = q.where(Auditoria.entidad == entidad)
    filas = (
        (await db.execute(q.order_by(Auditoria.fecha_hora.desc()).limit(limite)))
        .scalars()
        .all()
    )
    return [
        {
            "id": a.id_auditoria,
            "usuario_id": a.id_usuario,
            "accion": a.accion,
            "entidad": a.entidad,
            "entidad_id": a.id_entidad,
            "valor_anterior": a.valor_anterior,
            "valor_nuevo": a.valor_nuevo,
            "fecha_hora": a.fecha_hora,
        }
        for a in filas
    ]
