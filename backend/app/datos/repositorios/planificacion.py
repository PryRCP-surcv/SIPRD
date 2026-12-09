from sqlalchemy import select

from backend.app.datos.modelos import (
    Cliente,
    ParadaRuta,
    Pedido,
    RestriccionCliente,
    Ruta,
    Vehiculo,
)


async def vehiculos_disponibles(db, ids):
    consulta = select(Vehiculo).where(
        Vehiculo.id_vehiculo.in_(ids),
        Vehiculo.activo == True,
        Vehiculo.estado_operativo == "DISPONIBLE",
    )
    return (await db.scalars(consulta)).all()


async def paradas_del_plan(db, plan_id):
    consulta = (
        select(ParadaRuta)
        .join(Ruta, ParadaRuta.id_ruta == Ruta.id_ruta)
        .where(Ruta.id_planificacion == plan_id)
    )
    return (await db.scalars(consulta)).all()


async def pedidos_para_planificar(db, fecha, pendientes):
    consulta = (
        select(Pedido, Cliente)
        .join(Cliente, Pedido.id_cliente == Cliente.id_cliente)
        .where(
            Pedido.fecha_programada == fecha,
            Pedido.habilitado_despacho == True,
            (Pedido.estado == "PENDIENTE") | Pedido.id_pedido.in_(pendientes),
        )
        .order_by(Pedido.id_pedido)
    )
    return (await db.execute(consulta)).all()


async def restricciones_de_clientes(db, cliente_ids):
    consulta = select(RestriccionCliente).where(RestriccionCliente.id_cliente.in_(cliente_ids))
    return (await db.scalars(consulta)).all()
