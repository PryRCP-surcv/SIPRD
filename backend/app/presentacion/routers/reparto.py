from datetime import date

from fastapi import APIRouter, Depends, File, Form, UploadFile

from backend.app.core.seguridad import require_roles
from backend.app.core.errores import ErrorAccesoDenegado
from backend.app.datos.db import get_db
from backend.app.negocio import reparto as servicio

router = APIRouter(prefix="/reparto", tags=["Reparto"])


auth = require_roles(["REPARTIDOR", "ASISTENTE", "JEFE", "ADMINISTRADOR"])


consulta_evidencias = require_roles(["ASISTENTE", "JEFE", "ADMINISTRADOR"])


async def distribucion(usuario=Depends(require_roles(["ASISTENTE", "JEFE"]))):
    if usuario["rol"] not in ("ASISTENTE_DISTRIBUCION", "JEFE_DISTRIBUCION"):
        raise ErrorAccesoDenegado("La consulta de resultados corresponde a Distribución.")


@router.get("/resultados", dependencies=[Depends(distribucion)])
async def resultados(fecha: date, db=Depends(get_db)):
    return await servicio.resultados(fecha, db)


@router.get("/alertas-entrega", dependencies=[Depends(distribucion)])
async def alertas_entrega(fecha: date, db=Depends(get_db)):
    return await servicio.alertas_entrega(fecha, db)


@router.get("/mis-rutas")
async def mis_rutas(db=Depends(get_db), usuario=Depends(require_roles(["REPARTIDOR"]))):
    return await servicio.mis_rutas(db, usuario)


@router.get("/ruta/{ruta_id}")
async def obtener_ruta(ruta_id: int, db=Depends(get_db), usuario=Depends(auth)):
    return await servicio.obtener_ruta(ruta_id, db, usuario)


@router.post("/paradas/{parada_id}/evidencias", status_code=201)
async def evidencia(
    parada_id: int,
    archivo: UploadFile = File(...),
    descripcion: str = Form(""),
    db=Depends(get_db),
    usuario=Depends(auth),
):
    return await servicio.evidencia(parada_id, archivo, descripcion, db, usuario)


@router.get("/paradas/{parada_id}/evidencias")
async def listar_evidencias(
    parada_id: int,
    db=Depends(get_db),
    usuario=Depends(consulta_evidencias),
):
    """Evidencias físicas visibles para Distribución, no para Tesorería."""
    return await servicio.listar_evidencias(parada_id, db, usuario)


@router.get("/evidencias/{evidencia_id}/archivo")
async def ver_archivo_evidencia(
    evidencia_id: int,
    db=Depends(get_db),
    usuario=Depends(consulta_evidencias),
):
    return await servicio.ver_archivo_evidencia(evidencia_id, db, usuario)


@router.post("/paradas/{parada_id}/incidencias", status_code=201)
async def incidencia(
    parada_id: int,
    tipo: str = Form(...),
    descripcion: str = Form(...),
    db=Depends(get_db),
    usuario=Depends(auth),
):
    return await servicio.incidencia(parada_id, tipo, descripcion, db, usuario)
