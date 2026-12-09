from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from backend.app.core.seguridad import require_roles
from backend.app.datos.db import get_db
from backend.app.negocio import liquidaciones as servicio

router = APIRouter(prefix="/liquidaciones", tags=["Liquidaciones"])


lectura = require_roles(["TESORERIA"])


class Conteo(BaseModel):
    recibido: Decimal = Field(ge=0, max_digits=14, decimal_places=2)
    observacion: str = Field(default="", max_length=1000)


@router.get("")
async def listar(fecha: date, db=Depends(get_db), usuario=Depends(lectura)):
    return await servicio.listar(fecha, db, usuario)


@router.put("/{fecha}/{repartidor_id}")
async def guardar(fecha: date, repartidor_id: int, req: Conteo,
                  db=Depends(get_db), usuario=Depends(lectura)):
    return await servicio.guardar(fecha, repartidor_id, req, db, usuario)
