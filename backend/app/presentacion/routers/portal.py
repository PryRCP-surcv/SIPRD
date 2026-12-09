from datetime import date
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field

from backend.app.core.seguridad import require_roles
from backend.app.datos.db import get_db
from backend.app.negocio import portal as servicio

router = APIRouter(prefix="/portal", tags=["Portal del cliente"])


class Acceso(BaseModel):
    enlace: str = Field(min_length=1, max_length=2048)


class PagoDemo(Acceso):
    resultado: Literal["APROBADO", "RECHAZADO"] = "APROBADO"


@router.post("/enlaces/{parada_id}")
async def emitir(parada_id: int, response: Response, db=Depends(get_db),
                 usuario=Depends(require_roles(["REPARTIDOR"]))):
    return await servicio.emitir(parada_id, response, db, usuario)


@router.post("/consulta")
async def consultar(req: Acceso, response: Response, db=Depends(get_db)):
    return await servicio.consultar(req, response, db)


@router.post("/checkout")
async def iniciar_checkout(req: Acceso, response: Response, db=Depends(get_db)):
    return await servicio.iniciar_checkout(req, response, db)


@router.post("/estado-checkout")
async def estado_checkout(req: Acceso, response: Response, db=Depends(get_db)):
    return await servicio.estado_checkout(req, response, db)


@router.post("/notificaciones/mercadopago")
async def notificar(request: Request, db=Depends(get_db)):
    return await servicio.notificar(request, db)


@router.get("/tesoreria")
async def operaciones_digitales(fecha: date, db=Depends(get_db),
                                usuario=Depends(require_roles(["TESORERIA"]))):
    return await servicio.operaciones_digitales(fecha, db, usuario)


@router.post("/tesoreria/{referencia}/sincronizar")
async def sincronizar_pago(referencia: UUID, db=Depends(get_db),
                          usuario=Depends(require_roles(["TESORERIA"]))):
    return await servicio.sincronizar_pago(referencia, db, usuario)


@router.post("/pago-demo")
async def pagar_demo(req: PagoDemo, response: Response, db=Depends(get_db)):
    return await servicio.pagar_demo(req, response, db)
