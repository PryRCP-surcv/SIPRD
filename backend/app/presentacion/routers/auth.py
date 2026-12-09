from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.seguridad import obtener_usuario_actual
from backend.app.datos.db import get_db
from backend.app.negocio import auth as servicio

router = APIRouter(prefix="/auth", tags=["Autenticación"])


class LoginRequest(BaseModel):
    usuario: str
    clave: str


@router.post("/login")
async def login(req: LoginRequest, db: AsyncSession = Depends(get_db)):
    return await servicio.login(req, db)


@router.get("/yo")
async def yo(
    usuario: dict = Depends(obtener_usuario_actual), db: AsyncSession = Depends(get_db)
):
    return await servicio.yo(usuario, db)


@router.post("/salir")
async def salir(
    usuario: dict = Depends(obtener_usuario_actual), db: AsyncSession = Depends(get_db)
):
    return await servicio.salir(usuario, db)
