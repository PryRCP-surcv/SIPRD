from sqlalchemy import select

from backend.app.core.errores import ErrorNoEncontrado
from backend.app.datos.modelos import Cliente


async def listar_clientes(q, db, usuario):
    query = select(Cliente)
    if q:
        query = query.where(
            (Cliente.razon_social.ilike(f"%{q}%"))
            | (Cliente.distrito.ilike(f"%{q}%"))
            | (Cliente.codigo_externo.ilike(f"%{q}%"))
        )
    result = await db.execute(query.order_by(Cliente.razon_social).limit(1000))
    clientes = result.scalars().all()
    return [
        {
            "id": c.id,
            "codigo_externo": c.codigo_externo,
            "nombre": c.nombre,
            "direccion": c.direccion,
            "distrito": c.distrito,
            "lat": c.lat,
            "lon": c.lon,
        }
        for c in clientes
    ]


async def obtener_cliente(id, db, usuario):
    c = await db.get(Cliente, id)
    if not c:
        raise ErrorNoEncontrado("Cliente", id)
    return {
        "id": c.id,
        "codigo_externo": c.codigo_externo,
        "nombre": c.nombre,
        "direccion": c.direccion,
        "distrito": c.distrito,
        "lat": c.lat,
        "lon": c.lon,
    }
