from datetime import date

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.seguridad import obtener_usuario_actual
from backend.app.datos.db import get_db
from backend.app.negocio import accesos as servicio

router = APIRouter(prefix="/accesos-reparto", tags=["Accesos de reparto"])


ROLES_DISTRIBUCION = {"ASISTENTE", "JEFE", "ASISTENTE_DISTRIBUCION", "JEFE_DISTRIBUCION"}


async def distribucion(usuario: dict = Depends(obtener_usuario_actual)):
    """Las claves por placa sólo las administra Distribución con ese permiso."""
    if usuario["rol"] not in ROLES_DISTRIBUCION or "accesos" not in usuario.get("permisos", []):
        from backend.app.core.errores import ErrorAccesoDenegado

        raise ErrorAccesoDenegado("Los accesos de reparto son exclusivos de Distribución.")
    return usuario


@router.post("/generar")
async def generar(
    fecha: date,
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(distribucion),
):
    return await servicio.generar(fecha, db, usuario)


@router.get("")
async def listar(
    fecha: date,
    response: Response,
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(distribucion),
):
    return await servicio.listar(fecha, response, db, usuario)


@router.get("/{usuario_id}/clave")
async def consultar_clave(
    usuario_id: int,
    response: Response,
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(distribucion),
):
    return await servicio.consultar_clave(usuario_id, response, db, usuario)


@router.post("/{usuario_id}/regenerar")
async def regenerar(
    usuario_id: int,
    db: AsyncSession = Depends(get_db),
    usuario: dict = Depends(distribucion),
):
    return await servicio.regenerar(usuario_id, db, usuario)
