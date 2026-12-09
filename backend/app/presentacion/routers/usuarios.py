from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.seguridad import require_roles
from backend.app.datos.db import get_db
from backend.app.negocio import usuarios as servicio

router = APIRouter(prefix="/usuarios", tags=["Usuarios"])


class Crear(BaseModel):
    nombres: str
    apellidos: str
    correo: EmailStr
    clave: str = Field(min_length=12)
    rol: str
    nombre_usuario: str = Field(min_length=3, max_length=255)


class PermisosRol(BaseModel):
    permisos: list[str]


@router.get("")
async def listar(
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(require_roles(["ADMINISTRADOR"])),
):
    return await servicio.listar(db, usuario)


@router.post("", status_code=status.HTTP_201_CREATED)
async def crear(
    req: Crear,
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(require_roles(["ADMINISTRADOR"])),
):
    return await servicio.crear(req, db, usuario)


@router.post("/{usuario_id}/desactivar")
async def desactivar(
    usuario_id: int,
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(require_roles(["ADMINISTRADOR"])),
):
    return await servicio.desactivar(usuario_id, db, usuario)


@router.get("/roles")
async def roles(db=Depends(get_db), usuario=Depends(require_roles(["ADMINISTRADOR"]))):
    return await servicio.roles(db, usuario)


@router.put("/roles/{rol_id}/permisos")
async def cambiar_permisos(
    rol_id: int,
    req: PermisosRol,
    db=Depends(get_db),
    usuario=Depends(require_roles(["ADMINISTRADOR"])),
):
    return await servicio.cambiar_permisos(rol_id, req, db, usuario)


@router.put("/{usuario_id}")
async def modificar(
    usuario_id: int,
    req: Crear,
    db=Depends(get_db),
    usuario=Depends(require_roles(["ADMINISTRADOR"])),
):
    return await servicio.modificar(usuario_id, req, db, usuario)
