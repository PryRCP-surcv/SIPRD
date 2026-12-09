from typing import List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.seguridad import require_roles
from backend.app.datos.db import get_db
from backend.app.negocio import clientes as servicio

router = APIRouter(prefix="/clientes", tags=["Clientes y Reglas de Atención"])


@router.get("", response_model=List[dict])
async def listar_clientes(
    q: Optional[str] = Query(None, description="Búsqueda por nombre o distrito"),
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(require_roles(["ASISTENTE", "JEFE", "ADMINISTRADOR"])),
):
    return await servicio.listar_clientes(q, db, usuario)


@router.get("/{id}")
async def obtener_cliente(
    id: int,
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(require_roles(["ASISTENTE", "JEFE", "ADMINISTRADOR"])),
):
    return await servicio.obtener_cliente(id, db, usuario)
