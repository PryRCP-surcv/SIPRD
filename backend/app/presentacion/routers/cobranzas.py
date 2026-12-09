from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, File, UploadFile
from pydantic import BaseModel, Field

from backend.app.core.seguridad import require_roles
from backend.app.datos.db import get_db
from backend.app.negocio import cobranzas as servicio

router = APIRouter(prefix="/cobros", tags=["Cobranzas"])


lectura = require_roles(
    ["TESORERIA", "ASISTENTE", "JEFE", "ADMINISTRADOR", "REPARTIDOR"]
)


escritura = require_roles(["REPARTIDOR", "ASISTENTE", "JEFE"])


class DatosCobro(BaseModel):
    monto: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    medio_pago: str
    numero_operacion: str | None = Field(None, max_length=100)


class Registrar(DatosCobro):
    parada_id: int


class Contraste(BaseModel):
    resultado: str
    observacion: str | None = Field(None, max_length=1000)


@router.post("", status_code=201)
async def registrar(req: Registrar, db=Depends(get_db), usuario=Depends(escritura)):
    return await servicio.registrar(req, db, usuario)


@router.put("/{cobro_id}")
async def corregir(
    cobro_id: int, req: DatosCobro, db=Depends(get_db), usuario=Depends(escritura)
):
    return await servicio.corregir(cobro_id, req, db, usuario)


@router.post("/{cobro_id}/comprobante")
async def comprobante(
    cobro_id: int,
    archivo: UploadFile = File(...),
    db=Depends(get_db),
    usuario=Depends(escritura),
):
    return await servicio.comprobante(cobro_id, archivo, db, usuario)


@router.get("")
async def listar(
    estado: str | None = None,
    fecha: date | None = None,
    db=Depends(get_db),
    usuario=Depends(lectura),
    medio: str | None = None,
    busca: str | None = None,
):
    return await servicio.listar(estado, fecha, db, usuario, medio, busca)


@router.get("/exportacion.xlsx")
async def exportar(
    fecha: date | None = None,
    db=Depends(get_db),
    usuario=Depends(require_roles(["TESORERIA", "JEFE"])),
    estado: str | None = None,
    medio: str | None = None,
    busca: str | None = None,
):
    return await servicio.exportar(fecha, db, usuario, estado, medio, busca)


@router.get("/ultima-jornada")
async def ultima_jornada(db=Depends(get_db), usuario=Depends(require_roles(["TESORERIA"]))):
    return {"fecha": await servicio.ultima_jornada(db)}


@router.get("/por-pedido")
async def por_pedido(fecha: date, db=Depends(get_db), usuario=Depends(require_roles(["TESORERIA"]))):
    return await servicio.pedidos_cobrables(fecha, db)


@router.post("/{cobro_id}/contraste")
async def contrastar(
    cobro_id: int,
    req: Contraste,
    db=Depends(get_db),
    usuario=Depends(require_roles(["TESORERIA"])),
):
    return await servicio.contrastar(cobro_id, req, db, usuario)


@router.get("/{cobro_id}/comprobante/archivo")
async def descargar(cobro_id: int, db=Depends(get_db), usuario=Depends(lectura)):
    return await servicio.descargar(cobro_id, db, usuario)
