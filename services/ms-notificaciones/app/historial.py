"""Historial de notificaciones (RF-33): GET /notificaciones del contrato openapi/ms-notificaciones.yaml.

Autorización solo con el token y denegada por defecto: ADMIN y SECRETARIA ven todo; el REPRESENTANTE únicamente
los avisos de sus contactos (`Contacto.representante_usuario_id` es la cuenta del token). Cualquier otro rol
recibe 403. DOCENTE queda fuera a propósito: este servicio no sabe qué estudiantes tiene cada docente.
"""

import logging
import re
import uuid
from datetime import datetime
from typing import Annotated, Any, Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel
from sqlalchemy import Select, false, select
from sqlalchemy.orm import Session

from app.avisos import WHATSAPP_ASISTIDO, leer_datos_del_aviso
from app.consentimiento import evaluar
from app.db import Contacto, EventoRecibido, Notificacion, Plantilla
from app.plantillas import VARIABLES_PERMITIDAS
from app.seguridad import UsuarioToken, requiere_roles
from app.sesion import obtener_sesion
from app.telefono import normalizar_whatsapp

PERSONAL = ("ADMIN", "SECRETARIA")
LIMITE_MAXIMO = 100
LIMITE_POR_DEFECTO = 50
DESDE_MAXIMO = 1_000_000

Canal = Literal["PUSH", "WHATSAPP_ASISTIDO", "WHATSAPP_API"]
Motivo = Literal["CONFIRMACION_AUTORIZACION", "PROMEDIO_BAJO", "FALTA_SIN_JUSTIFICAR", "TAREA_BAJA"]
Estado = Literal[
    "EN_COLA", "PREPARADA", "ENVIANDO", "ENVIADA", "ENTREGADA", "FALLIDA", "POR_REVISAR", "SIN_AUTORIZACION",
    "ENVIADA_MANUAL", "DESCARTADA"
]

registro = logging.getLogger("uvicorn.error")
_VARIABLE = re.compile(r"\{\{(\d+)\}\}")
enrutador = APIRouter(prefix="/notificaciones", tags=["Notificaciones e Historial"])


class NotificacionRespuesta(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    id: uuid.UUID
    contacto_id: uuid.UUID
    plantilla_id: uuid.UUID
    evento_id: uuid.UUID | None
    canal: str
    motivo: str
    clave_antiduplicado: str | None
    estado: str
    motivo_fallo: str | None
    enlace_wa_me: str | None = None
    enviada_por_usuario_id: uuid.UUID | None
    intentos: int
    id_mensaje_proveedor: str | None
    creada_en: datetime
    enviada_en: datetime | None
    version: int


UsuarioDelHistorial = Annotated[UsuarioToken, Depends(requiere_roles(*PERSONAL, "REPRESENTANTE"))]
Sesion = Annotated[Session, Depends(obtener_sesion)]


def _es_personal(usuario: UsuarioToken) -> bool:
    return any(rol in PERSONAL for rol in usuario.roles)


def _cuenta(usuario: UsuarioToken) -> uuid.UUID | None:
    try:
        return uuid.UUID(usuario.id)
    except ValueError:
        return None


def redactar_mensaje(texto: str, datos: dict[str, Any], motivo: str) -> str | None:
    """El texto de la plantilla con sus variables puestas, o None si el aviso no trae lo necesario."""
    try:
        variables = leer_datos_del_aviso(motivo, datos).variables
        valores = dict(zip(sorted(VARIABLES_PERMITIDAS[motivo]), variables, strict=True))
        # Una sola pasada (una variable sin dato lanza KeyError): un valor que parezca {{2}} no se vuelve a sustituir
        return _VARIABLE.sub(lambda m: valores[int(m.group(1))], texto)
    except Exception as error:  # noqa: BLE001 - un aviso con datos raros nunca debe tumbar el listado
        # Solo la clase del error: su texto podría traer datos personales (RNF-05)
        registro.warning("No se pudo redactar un aviso de WhatsApp: %s", type(error).__name__)
        return None


def armar_enlace_wa_me(whatsapp: str, texto: str, datos: dict[str, Any], motivo: str) -> str | None:
    """`https://wa.me/<dígitos>?text=<texto codificado>` o None si el aviso no trae lo necesario."""
    mensaje = redactar_mensaje(texto, datos, motivo)
    try:
        numero = normalizar_whatsapp(whatsapp).removeprefix("+")
    except Exception as error:  # noqa: BLE001
        registro.warning("No se pudo armar el enlace de WhatsApp de un aviso: %s", type(error).__name__)
        return None
    if mensaje is None or not numero.isascii():
        return None
    return f"https://wa.me/{numero}?text={quote(mensaje, safe='')}"


def _consulta(
    usuario: UsuarioToken,
    estudiante_id: uuid.UUID | None,
    contacto_id: uuid.UUID | None,
    canal: str | None,
    motivo: str | None,
    estado: str | None,
) -> Select[Any]:
    consulta = (
        select(Notificacion, Contacto, Plantilla.texto, EventoRecibido.datos)
        .join(Contacto, Contacto.id == Notificacion.contacto_id)
        .join(Plantilla, Plantilla.id == Notificacion.plantilla_id)
        .outerjoin(EventoRecibido, EventoRecibido.id == Notificacion.evento_id)
    )
    if not _es_personal(usuario):
        # Sin cuenta válida no hay nada que ver (nunca None == None)
        propio = _cuenta(usuario)
        consulta = consulta.where(false() if propio is None else Contacto.representante_usuario_id == propio)
    filtros = (
        (Contacto.estudiante_id, estudiante_id),
        (Notificacion.contacto_id, contacto_id),
        (Notificacion.canal, canal),
        (Notificacion.motivo, motivo),
        (Notificacion.estado, estado),
    )
    for columna, valor in filtros:
        if valor is not None:
            consulta = consulta.where(columna == valor)
    return consulta


def _respuesta(
    aviso: Notificacion, contacto: Contacto, texto: str, datos: dict[str, Any] | None, es_personal: bool
) -> NotificacionRespuesta:
    cuerpo = NotificacionRespuesta.model_validate(aviso, from_attributes=True)
    if not es_personal:
        # Dato interno o del personal: el representante solo ve el estado de sus avisos
        return cuerpo.model_copy(
            update={"clave_antiduplicado": None, "enviada_por_usuario_id": None, "id_mensaje_proveedor": None}
        )
    preparada = aviso.canal == WHATSAPP_ASISTIDO and aviso.estado == "PREPARADA"
    # El representante pudo darse de baja después de preparar el aviso: sin autorización vigente no hay enlace
    if preparada and datos is not None and evaluar(contacto).autorizado:
        cuerpo.enlace_wa_me = armar_enlace_wa_me(contacto.whatsapp, texto, datos, aviso.motivo)
    return cuerpo


@enrutador.get("", response_model=list[NotificacionRespuesta], response_model_by_alias=True,
               summary="Historial de notificaciones")
def listar_notificaciones(
    usuario: UsuarioDelHistorial,
    sesion: Sesion,
    respuesta: Response,
    estudiante_id: Annotated[uuid.UUID | None, Query(alias="estudianteId")] = None,
    contacto_id: Annotated[uuid.UUID | None, Query(alias="contactoId")] = None,
    canal: Canal | None = None,
    motivo: Motivo | None = None,
    estado: Estado | None = None,
    desde: Annotated[int, Query(ge=0, le=DESDE_MAXIMO)] = 0,
    limite: Annotated[int, Query(ge=1, le=LIMITE_MAXIMO)] = LIMITE_POR_DEFECTO,
) -> list[NotificacionRespuesta]:
    respuesta.headers.update({"Cache-Control": "no-store", "Pragma": "no-cache"})
    consulta = _consulta(usuario, estudiante_id, contacto_id, canal, motivo, estado)
    # Orden total y estable: dos páginas seguidas nunca repiten ni se saltan avisos
    consulta = consulta.order_by(Notificacion.creada_en.desc(), Notificacion.id.desc()).offset(desde).limit(limite)
    personal = _es_personal(usuario)
    return [_respuesta(aviso, contacto, texto, datos, personal) for aviso, contacto, texto, datos in sesion.execute(consulta)]
