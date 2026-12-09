from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from backend.app.core.seguridad import require_roles
from backend.app.datos.db import get_db
from backend.app.negocio import planificacion as servicio
from backend.app.negocio.planificacion import Ajustar, Parametros

router = APIRouter(prefix="/planificaciones", tags=["Planificación de rutas"])


auth = require_roles(["ASISTENTE", "JEFE"])




class Crear(BaseModel):
    fecha: date
    vehiculo_ids: list[int] = Field(min_length=1)
    parametros: Parametros = Parametros()
    replanificar_id: int | None = None


Latitud = Annotated[float, Field(ge=-90, le=90)]


Longitud = Annotated[float, Field(ge=-180, le=180)]


class TrazadoPrevia(BaseModel):
    paradas: list[tuple[Latitud, Longitud]] = Field(min_length=1, max_length=100)






class Reasignar(BaseModel):
    ruta_origen_id: int
    ruta_destino_id: int
    posicion: int = Field(ge=1)


class Bloquear(BaseModel):
    bloqueada: bool


@router.post("/comparar-flota")
async def comparar(req: Crear, db=Depends(get_db), usuario=Depends(auth)):
    return await servicio.comparar(req, db, usuario)


@router.post("/previsualizar")
async def preview(req: Crear, db=Depends(get_db), usuario=Depends(auth)):
    return await servicio.preview(req, db, usuario)


@router.post("", status_code=201)
async def crear(req: Crear, db=Depends(get_db), usuario=Depends(auth)):
    return await servicio.crear(req, db, usuario)


@router.get("")
async def listar(fecha: date | None = None, db=Depends(get_db), usuario=Depends(auth)):
    return await servicio.listar(fecha, db, usuario)


@router.post("/trazado-previo")
async def geometria_previa(req: TrazadoPrevia, usuario=Depends(auth)):
    return await servicio.geometria_previa(req, usuario)


@router.get("/{plan_id}")
async def obtener(plan_id: int, db=Depends(get_db), usuario=Depends(auth)):
    return await servicio.obtener(plan_id, db, usuario)


@router.get("/{plan_id}/rutas/{ruta_id}/trazado")
async def geometria(
    plan_id: int, ruta_id: int, db=Depends(get_db), usuario=Depends(auth)
):
    return await servicio.geometria(plan_id, ruta_id, db, usuario)


@router.put("/{plan_id}/distribucion")
async def actualizar_distribucion(
    plan_id: int, req: Ajustar, db=Depends(get_db), usuario=Depends(auth)
):
    return await servicio.actualizar_distribucion(plan_id, req, db, usuario)


@router.put("/{plan_id}/paradas/{parada_id}/reasignacion")
async def reasignar_parada(plan_id: int, parada_id: int, req: Reasignar,
                          db=Depends(get_db), usuario=Depends(auth)):
    return await servicio.reasignar_parada(plan_id, parada_id, req, db, usuario)


@router.put("/{plan_id}/paradas/{parada_id}/bloqueo")
async def bloqueo(
    plan_id: int,
    parada_id: int,
    req: Bloquear,
    db=Depends(get_db),
    usuario=Depends(auth),
):
    return await servicio.bloqueo(plan_id, parada_id, req, db, usuario)


@router.post("/{plan_id}/confirmar")
async def confirmar(plan_id: int, db=Depends(get_db), usuario=Depends(auth)):
    return await servicio.confirmar(plan_id, db, usuario)
