from datetime import date, time
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, model_validator

from backend.app.core.seguridad import require_roles
from backend.app.datos.db import get_db
from backend.app.negocio import reglas_atencion as servicio

router = APIRouter(tags=["Restricciones de clientes"])


autorizado = require_roles(["ASISTENTE", "JEFE", "ADMINISTRADOR"])


class Disponibilidad(BaseModel):
    dias: list[int] | None = None
    hora_inicio: time | None = None
    hora_fin: time | None = None
    fecha_especifica: date | None = None
    tipo_restriccion: Literal["RECIBE", "NO_RECIBE", "VENTANA_HORARIA"] = "RECIBE"

    @model_validator(mode="after")
    def comprobar(self):
        if self.dias is not None and (not self.dias or set(self.dias) - set(range(7))):
            raise ValueError("Seleccione al menos un día válido.")
        if (self.hora_inicio is None) != (self.hora_fin is None) or (
            self.hora_inicio and self.hora_inicio >= self.hora_fin
        ):
            raise ValueError("El intervalo horario no es válido.")
        return self


class DatosRestriccion(BaseModel):
    tipo_restriccion: Literal["RECIBE", "NO_RECIBE", "PRIORIDAD", "VENTANA_HORARIA"]
    dia_semana: int | None = Field(None, ge=1, le=7)
    fecha_especifica: date | None = None
    hora_inicio: time | None = None
    hora_fin: time | None = None
    observacion: str | None = Field(None, max_length=500)

    @model_validator(mode="after")
    def verificar(self):
        if (self.hora_inicio is None) != (self.hora_fin is None):
            raise ValueError("Indique las dos horas del intervalo.")
        if self.hora_inicio is not None and self.hora_inicio >= self.hora_fin:
            raise ValueError("La hora de fin debe ser posterior al inicio.")
        if not self.dia_semana and not self.fecha_especifica and not self.hora_inicio:
            raise ValueError("Indique día, fecha específica o intervalo horario.")
        return self


@router.get("/restricciones")
async def todas(db=Depends(get_db), usuario=Depends(autorizado)):
    return await servicio.todas(db, usuario)


@router.put("/clientes/{cliente_id}/disponibilidad")
async def disponibilidad(
    cliente_id: int,
    req: Disponibilidad,
    db=Depends(get_db),
    usuario=Depends(autorizado),
):
    return await servicio.disponibilidad(cliente_id, req, db, usuario)


@router.get("/clientes/{cliente_id}/restricciones")
async def listar(cliente_id: int, db=Depends(get_db), usuario=Depends(autorizado)):
    return await servicio.listar(cliente_id, db, usuario)


@router.post("/clientes/{cliente_id}/restricciones", status_code=201)
async def crear(
    cliente_id: int,
    req: DatosRestriccion,
    db=Depends(get_db),
    usuario=Depends(autorizado),
):
    return await servicio.crear(cliente_id, req, db, usuario)


@router.put("/restricciones/{restriccion_id}")
async def actualizar(
    restriccion_id: int,
    req: DatosRestriccion,
    db=Depends(get_db),
    usuario=Depends(autorizado),
):
    return await servicio.actualizar(restriccion_id, req, db, usuario)


@router.post("/restricciones/{restriccion_id}/desactivar")
async def desactivar(
    restriccion_id: int, db=Depends(get_db), usuario=Depends(autorizado)
):
    return await servicio.desactivar(restriccion_id, db, usuario)
