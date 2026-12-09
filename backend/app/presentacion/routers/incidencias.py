from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.seguridad import require_roles
from backend.app.datos.db import get_db
from backend.app.negocio import incidencias as servicio

router = APIRouter(prefix="/incidencias", tags=["Incidencias"])


class Actualizar(BaseModel):
    estado: Literal["ABIERTA", "EN_REVISION", "RESUELTA", "CANCELADA"]


@router.get("")
async def listar(
    estado: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(require_roles(["ASISTENTE", "JEFE", "ADMINISTRADOR"])),
):
    return await servicio.listar(estado, db, usuario)


@router.patch("/{incidencia_id}")
async def actualizar(
    incidencia_id: int,
    req: Actualizar,
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(require_roles(["ASISTENTE", "JEFE", "ADMINISTRADOR"])),
):
    return await servicio.actualizar(incidencia_id, req, db, usuario)
