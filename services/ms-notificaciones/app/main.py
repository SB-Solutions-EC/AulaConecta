"""ms-notificaciones de AulaConecta.

Expone /health sin detalles internos y los endpoints protegidos con el token de ms-identidad
(T1106-M), alineados con el contrato openapi/ms-notificaciones.yaml y el gateway Traefik.
Los errores siguen la forma ErrorApi: {codigo, mensaje, timestamp}.
"""

import asyncio
import logging
import os
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated, Literal

from alembic import command
from alembic.config import Config
from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.avisos import manejar_evento
from app.consumidor import Consumidor
from app.contactos import enrutador as enrutador_contactos
from app.db import Plantilla
from app.envios import enrutador as enrutador_envios
from app.historial import enrutador as enrutador_historial
from app.metricas import iniciar_servidor_metricas, puerto_metricas, registrar_metricas
from app.seguridad import UsuarioToken, requiere_roles
from app.sesion import nueva_sesion, obtener_sesion
from app.whatsapp_config import cargar_configuracion_whatsapp

# El logger de uvicorn sí muestra INFO en el contenedor
registro = logging.getLogger("uvicorn.error")

RUTA_ALEMBIC_INI = Path(__file__).resolve().parents[1] / "alembic.ini"


class RespuestaSalud(BaseModel):
    """Estado de disponibilidad del microservicio."""

    status: Literal["UP", "DOWN"]


class PlantillaRespuesta(BaseModel):
    """Plantilla oficial de aviso (sin notas detalladas, RNF-05)."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    id: uuid.UUID
    codigo: str
    texto: str
    nombre_meta: str | None
    activa: bool
    version: int


CODIGOS_POR_ESTADO = {
    400: "VALIDACION",
    401: "NO_AUTORIZADO",
    403: "ACCESO_DENEGADO",
    404: "NO_ENCONTRADO",
    405: "METODO_NO_PERMITIDO",
    409: "CONFLICTO",
}


def respuesta_error(
    estado: int, codigo: str, mensaje: str, cabeceras: dict[str, str] | None = None
) -> JSONResponse:
    """Respuesta con la forma ErrorApi del contrato."""
    return JSONResponse(
        status_code=estado,
        content={
            "codigo": codigo,
            "mensaje": mensaje,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
        headers=cabeceras,
    )


def registrar_manejadores(aplicacion: FastAPI) -> None:
    """Todos los errores salen como ErrorApi, sin rutas ni detalles internos."""

    @aplicacion.exception_handler(StarletteHTTPException)
    async def _error_http(_: Request, error: StarletteHTTPException) -> JSONResponse:
        if isinstance(error.detail, dict):
            codigo = str(error.detail.get("codigo"))
            mensaje = str(error.detail.get("mensaje"))
        else:
            codigo = CODIGOS_POR_ESTADO.get(error.status_code, "ERROR")
            mensaje = "No se pudo atender la solicitud."
        return respuesta_error(error.status_code, codigo, mensaje, error.headers)

    @aplicacion.exception_handler(RequestValidationError)
    async def _error_validacion(_: Request, __: RequestValidationError) -> JSONResponse:
        return respuesta_error(400, "VALIDACION", "Los datos enviados no son válidos.")


def ejecutar_migraciones_al_arrancar() -> None:
    """Aplica las migraciones de Alembic cuando DATABASE_URL está configurada."""
    if not os.getenv("DATABASE_URL") or os.getenv("SALTAR_MIGRACIONES") == "1":
        return
    cfg = Config(str(RUTA_ALEMBIC_INI))
    cfg.set_main_option(
        "script_location", str(RUTA_ALEMBIC_INI.parent / "alembic")
    )
    command.upgrade(cfg, "head")


@asynccontextmanager
async def ciclo_de_vida(aplicacion: FastAPI) -> AsyncIterator[None]:
    """Al arrancar valida WhatsApp (T1221-A), abre las métricas (T1202-A) y, si hay RABBITMQ_URL, el consumidor (T1223-A)."""
    # Si el nivel 3 quedó a medias el servicio no arranca: se nota al desplegar y no con el primer aviso
    aplicacion.state.whatsapp = cargar_configuracion_whatsapp(os.environ)
    registro.info(
        "WhatsApp Cloud API: %s",
        aplicacion.state.whatsapp.resumen() if aplicacion.state.whatsapp else "apagado (avisos por Push y WhatsApp asistido)",
    )
    puerto = puerto_metricas()
    servidor = iniciar_servidor_metricas(puerto)[0] if puerto >= 0 else None
    url_rabbitmq = os.getenv("RABBITMQ_URL")
    consumidor = Consumidor(url_rabbitmq, nueva_sesion, manejar_evento) if url_rabbitmq else None
    if consumidor is not None:
        consumidor.iniciar()
    try:
        yield
    finally:
        if consumidor is not None:
            # Espera al hilo sin bloquear el event loop
            await asyncio.to_thread(consumidor.detener)
        if servidor is not None:
            servidor.shutdown()


def crear_aplicacion() -> FastAPI:
    """Crea y configura la instancia de FastAPI de ms-notificaciones."""
    ejecutar_migraciones_al_arrancar()
    aplicacion = FastAPI(
        lifespan=ciclo_de_vida,
        title="AulaConecta — ms-notificaciones API",
        version="0.1.0",
        description=(
            "Microservicio de notificaciones y consentimiento de AulaConecta "
            "(Web Push, WhatsApp asistido y WhatsApp Cloud API)."
        ),
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )

    @aplicacion.get(
        "/health",
        response_model=RespuestaSalud,
        tags=["Salud"],
        summary="Estado de salud del servicio",
    )
    def obtener_salud() -> RespuestaSalud:
        return RespuestaSalud(status="UP")

    @aplicacion.get(
        "/plantillas",
        response_model=list[PlantillaRespuesta],
        response_model_by_alias=True,
        tags=["Plantillas"],
        summary="Plantillas oficiales de avisos",
    )
    def listar_plantillas(
        _usuario: Annotated[
            UsuarioToken, Depends(requiere_roles("ADMIN", "SECRETARIA", "DOCENTE"))
        ],
        sesion: Annotated[Session, Depends(obtener_sesion)],
    ) -> list[PlantillaRespuesta]:
        filas = sesion.scalars(select(Plantilla).order_by(Plantilla.codigo)).all()
        return [
            PlantillaRespuesta(
                id=f.id,
                codigo=f.codigo,
                texto=f.texto,
                nombre_meta=f.nombre_meta,
                activa=f.activa,
                version=f.version,
            )
            for f in filas
        ]

    aplicacion.include_router(enrutador_contactos)
    aplicacion.include_router(enrutador_historial)
    aplicacion.include_router(enrutador_envios)
    registrar_manejadores(aplicacion)
    registrar_metricas(aplicacion)

    return aplicacion


app = crear_aplicacion()
