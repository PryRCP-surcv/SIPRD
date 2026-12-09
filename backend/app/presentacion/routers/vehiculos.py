from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.seguridad import require_roles
from backend.app.datos.db import get_db
from backend.app.negocio import vehiculos as servicio

router = APIRouter(prefix="/vehiculos", tags=["Vehículos"])


class Crear(BaseModel):
    codigo_externo: str
    placa: str
    marca: Optional[str] = None
    modelo: Optional[str] = None
    capacidad_kg: float = Field(gt=0, allow_inf_nan=False)
    capacidad_m3: float = Field(gt=0, allow_inf_nan=False)
    estado_operativo: Literal["DISPONIBLE", "MANTENIMIENTO", "INACTIVO"] = "DISPONIBLE"
    activo: bool = True


@router.get("")
async def listar(
    disponibles: Optional[bool] = Query(None),
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(require_roles(["ASISTENTE", "JEFE", "ADMINISTRADOR"])),
):
    return await servicio.listar(disponibles, db, usuario)


@router.post("", status_code=status.HTTP_201_CREATED)
async def crear(
    req: Crear,
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(require_roles(["ASISTENTE", "JEFE", "ADMINISTRADOR"])),
):
    return await servicio.crear(req, db, usuario)


@router.post("/{vehiculo_id}/desactivar")
async def desactivar(
    vehiculo_id: int,
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(require_roles(["ASISTENTE", "JEFE", "ADMINISTRADOR"])),
):
    return await servicio.desactivar(vehiculo_id, db, usuario)


@router.put("/{vehiculo_id}")
async def actualizar(
    vehiculo_id: int,
    req: Crear,
    db=Depends(get_db),
    usuario=Depends(require_roles(["ASISTENTE", "JEFE", "ADMINISTRADOR"])),
):
    return await servicio.actualizar(vehiculo_id, req, db, usuario)
