from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.seguridad import require_roles
from backend.app.datos.db import get_db
from backend.app.negocio import auditoria as servicio

router = APIRouter(prefix="/auditoria", tags=["Auditoría"])


@router.get("")
async def listar(
    entidad: Optional[str] = Query(None),
    limite: int = Query(50, le=200),
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(require_roles(["ADMINISTRADOR", "JEFE"])),
):
    return await servicio.listar(entidad, limite, db, usuario)
