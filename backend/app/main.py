import asyncio
import uuid
import time
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from backend.app.core.config import settings
from backend.app.core.errores import ErrorDominio, manejador_error_dominio
from backend.app.core.logging import configurar_logging, logger
from backend.app.datos.db import engine, AsyncSessionLocal
from backend.app.seed import inicializar_bd

# Importar routers modulares
from backend.app.presentacion.routers.auth import router as auth_router
from backend.app.presentacion.routers.usuarios import router as usuarios_router
from backend.app.presentacion.routers.vehiculos import router as vehiculos_router
from backend.app.presentacion.routers.clientes import router as clientes_router
from backend.app.presentacion.routers.reglas_atencion import router as reglas_router
from backend.app.presentacion.routers.pedidos import router as pedidos_router
from backend.app.presentacion.routers.planificacion import router as planificacion_router
from backend.app.presentacion.routers.reparto import router as reparto_router
from backend.app.presentacion.routers.incidencias import router as incidencias_router
from backend.app.presentacion.routers.cobranzas import router as cobranzas_router
from backend.app.presentacion.routers.liquidaciones import router as liquidaciones_router
from backend.app.presentacion.routers.portal import router as portal_router
from backend.app.presentacion.routers.auditoria import router as auditoria_router
from backend.app.presentacion.routers.accesos import router as accesos_router

configurar_logging()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # El esquema se gestiona mediante la migración SQL versionada.
    logger.info("Iniciando SIPRD Backend y verificando base de datos...")
    await inicializar_bd()
    logger.info("Esquema de base de datos verificado.")

    async def rotacion_diaria():
        from backend.app.negocio.accesos_jornada import asegurar_accesos, LIMA
        from datetime import datetime, timedelta

        while True:
            try:
                async with AsyncSessionLocal() as db:
                    await asegurar_accesos(db, datetime.now(LIMA).date())
                    await db.commit()
            except Exception:
                logger.warning(
                    "No se pudo actualizar el acceso de jornada; se reintentará."
                )
            siguiente = (datetime.now(LIMA) + timedelta(days=1)).replace(hour=0, minute=0, second=2, microsecond=0)
            await asyncio.sleep(max(1, (siguiente - datetime.now(LIMA)).total_seconds()))

    tarea = asyncio.create_task(rotacion_diaria())
    yield
    tarea.cancel()
    try:
        await tarea
    except asyncio.CancelledError:
        pass
    # Limpieza al cerrar
    await engine.dispose()
    logger.info("SIPRD Backend apagado ordenadamente.")


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    description="API Monolítica Modular Hexagonal de SIPRD (Alfa Distribuidores S.A.)",
    lifespan=lifespan,
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Middleware de request_id y structlog
@app.middleware("http")
async def structlog_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID", str(uuid.uuid4()))
    request.state.request_id = request_id
    inicio = time.time()
    response = await call_next(request)
    duracion = time.time() - inicio
    response.headers["X-Request-ID"] = request_id
    logger.info(
        "http_peticion",
        metodo=request.method,
        ruta=request.url.path,
        status=response.status_code,
        duracion_ms=round(duracion * 1000, 2),
        request_id=request_id,
    )
    return response


# Manejador global de excepciones de dominio
app.add_exception_handler(ErrorDominio, manejador_error_dominio)


# Liveness y Readiness
@app.get("/salud", tags=["Sistema"])
@app.get("/api/v1/salud", tags=["Sistema"])
async def salud():
    return {
        "estado": "OK",
        "sistema": "SIPRD API",
        "version": settings.VERSION,
        "entorno": settings.ENTORNO,
    }


from sqlalchemy import select, text
from backend.app.datos.modelos import Usuario


@app.get("/listo", tags=["Sistema"])
async def listo(request: Request):
    etapa = "conexion_postgresql"
    try:
        async with AsyncSessionLocal() as session:
            for etapa, consulta in (
                ("esquema_usuarios", select(Usuario).limit(1)),
                ("esquema_pagos", text("SELECT 1 FROM siprd.pagos_digitales LIMIT 1")),
            ):
                inicio = time.perf_counter()
                await session.execute(consulta)
                logger.info("listo_etapa", request_id=request.state.request_id,
                            etapa=etapa, duracion_ms=round((time.perf_counter() - inicio) * 1000, 2))
        return {"estado": "LISTO", "bd": "CONECTADA"}
    except Exception:
        logger.warning("listo_error", request_id=request.state.request_id, etapa=etapa)
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "estado": "NO_LISTO",
                "detalle": "No se pudo verificar la conexión con PostgreSQL.",
            },
        )


# Montar routers bajo /api/v1
app.include_router(auth_router, prefix="/api/v1")
app.include_router(usuarios_router, prefix="/api/v1")
app.include_router(vehiculos_router, prefix="/api/v1")
app.include_router(clientes_router, prefix="/api/v1")
app.include_router(reglas_router, prefix="/api/v1")
app.include_router(pedidos_router, prefix="/api/v1")
app.include_router(planificacion_router, prefix="/api/v1")
app.include_router(reparto_router, prefix="/api/v1")
app.include_router(incidencias_router, prefix="/api/v1")
app.include_router(cobranzas_router, prefix="/api/v1")
app.include_router(liquidaciones_router, prefix="/api/v1")
app.include_router(portal_router, prefix="/api/v1")
app.include_router(auditoria_router, prefix="/api/v1")
app.include_router(accesos_router, prefix="/api/v1")

if settings.FRONTEND_DIST:
    from starlette.staticfiles import StaticFiles

    app.mount("/", StaticFiles(directory=settings.FRONTEND_DIST, html=True), name="frontend")

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("backend.app.main:app", host="127.0.0.1", port=8000, reload=True)
