from typing import List, Optional

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.seguridad import require_roles
from backend.app.datos.db import get_db
from backend.app.negocio import pedidos as servicio

router = APIRouter(prefix="/pedidos", tags=["Pedidos"])


class ImportarPedidosRequest(BaseModel):
    fecha_programada: str
    origen: str = "BASE_CORPORATIVA"
    pedidos_datos: List[dict] = []


@router.get("")
async def listar_pedidos(
    estado: Optional[str] = Query(None),
    fecha: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(
        require_roles(["ASISTENTE", "JEFE", "ADMINISTRADOR", "TESORERIA"])
    ),
):
    return await servicio.listar_pedidos(estado, fecha, db, usuario)


@router.post("/importaciones", status_code=status.HTTP_201_CREATED)
async def importar_pedidos(
    req: ImportarPedidosRequest,
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(require_roles(["ASISTENTE", "JEFE", "ADMINISTRADOR"])),
):
    return await servicio.importar_pedidos(req, db, usuario)


@router.post("/{pedido_id}/cerrar")
async def cerrar_pedido(
    pedido_id: int,
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(
        require_roles(["TESORERIA", "REPARTIDOR", "ASISTENTE", "JEFE", "ADMINISTRADOR"])
    ),
):
    return await servicio.cerrar_pedido(pedido_id, db, usuario)
