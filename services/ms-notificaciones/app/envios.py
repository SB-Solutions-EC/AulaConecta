"""Envío asistido de avisos (CR-01, nivel 2): la secretaría o el vicerrector revisan los avisos preparados,
los abren en WhatsApp desde el número de la institución y dejan constancia. Es gratuito: el sistema no envía
nada por su cuenta.

Solo ADMIN y SECRETARIA. Hay dos números: el de secretaría (obligatorio una vez registrado) y el de
vicerrectorado (opcional). Cambiarlos es solo de ADMIN y pide el número anterior como confirmación.
"""

import uuid
from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.avisos import WHATSAPP_ASISTIDO
from app.consentimiento import evaluar
from app.db import Contacto, EventoRecibido, Notificacion, NumeroInstitucional, Plantilla
from app.historial import PERSONAL, redactar_mensaje
from app.seguridad import UsuarioToken, error_api, requiere_roles
from app.sesion import obtener_sesion
from app.telefono import NumeroInvalido, normalizar_whatsapp

LIMITE_PENDIENTES = 500
Puesto = Literal["SECRETARIA", "VICERRECTORADO"]

enrutador = APIRouter(tags=["Envío asistido"])
Personal = Annotated[UsuarioToken, Depends(requiere_roles(*PERSONAL))]
Vicerrectorado = Annotated[UsuarioToken, Depends(requiere_roles("ADMIN"))]
Sesion = Annotated[Session, Depends(obtener_sesion)]


class Modelo(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class AvisoPendiente(Modelo):
    id: uuid.UUID
    version: int
    motivo: str
    estudiante: str
    representante: str
    materia: str
    tarea: str | None = None
    fecha: str | None = None
    numero: str
    mensaje: str
    creada_en: datetime


class SolicitudEnvio(Modelo):
    version: int = Field(ge=0)


class ResultadoEnvio(Modelo):
    id: uuid.UUID
    estado: str
    version: int


class SolicitudEnviada(SolicitudEnvio):
    # El texto tal como quedó tras la revisión; si falta, se guarda el de la plantilla
    mensaje: str | None = Field(default=None, max_length=2000)


class RegistroEnvio(Modelo):
    id: uuid.UUID
    estado: str
    motivo: str
    estudiante: str
    representante: str
    materia: str
    tarea: str | None = None
    numero: str
    mensaje: str | None = None
    puesto: str | None = None
    numero_origen: str | None = None
    usuario_id: uuid.UUID | None = None
    atendida_en: datetime


class NumerosRespuesta(Modelo):
    secretaria: str | None = None
    vicerrectorado: str | None = None


class SolicitudNumero(Modelo):
    puesto: Puesto
    # Nulo o vacío: quitar el número (solo el de vicerrectorado)
    numero: str | None = Field(default=None, max_length=30)
    # El número vigente tal como se ve en pantalla (null si aún no hay): confirma sobre qué se está cambiando
    numero_anterior: str | None


def _sin_cache(respuesta: Response) -> None:
    respuesta.headers.update({"Cache-Control": "no-store", "Pragma": "no-cache"})


@enrutador.get("/notificaciones/pendientes", response_model=list[AvisoPendiente], response_model_by_alias=True,
               summary="Avisos preparados que faltan por enviar")
def listar_pendientes(usuario: Personal, sesion: Sesion, respuesta: Response) -> list[AvisoPendiente]:
    _sin_cache(respuesta)
    filas = sesion.execute(
        select(Notificacion, Contacto, Plantilla.texto, EventoRecibido.datos)
        .join(Contacto, Contacto.id == Notificacion.contacto_id)
        .join(Plantilla, Plantilla.id == Notificacion.plantilla_id)
        .join(EventoRecibido, EventoRecibido.id == Notificacion.evento_id)
        .where(Notificacion.canal == WHATSAPP_ASISTIDO, Notificacion.estado == "PREPARADA")
        .order_by(Notificacion.creada_en, Notificacion.id)
        .limit(LIMITE_PENDIENTES)
    )
    pendientes = []
    for aviso, contacto, texto, datos in filas:
        # El representante pudo darse de baja después de preparar el aviso
        mensaje = redactar_mensaje(texto, datos, aviso.motivo) if evaluar(contacto).autorizado else None
        if mensaje is None:
            continue
        pendientes.append(AvisoPendiente(
            id=aviso.id, version=aviso.version, motivo=aviso.motivo, estudiante=datos["estudiante"],
            representante=datos["representante"], materia=datos["materia"], tarea=datos.get("tarea"),
            fecha=datos.get("fecha"), numero=contacto.whatsapp, mensaje=mensaje, creada_en=aviso.creada_en,
        ))
    return pendientes


@enrutador.get("/notificaciones/registro", response_model=list[RegistroEnvio], response_model_by_alias=True,
               summary="Auditoría: quién envió o quitó cada aviso")
def ver_registro(usuario: Personal, sesion: Sesion, respuesta: Response) -> list[RegistroEnvio]:
    _sin_cache(respuesta)
    filas = sesion.execute(
        select(Notificacion, Contacto.whatsapp, EventoRecibido.datos)
        .join(Contacto, Contacto.id == Notificacion.contacto_id)
        .join(EventoRecibido, EventoRecibido.id == Notificacion.evento_id)
        .where(Notificacion.atendida_en.is_not(None))
        .order_by(Notificacion.atendida_en.desc(), Notificacion.id)
        .limit(LIMITE_PENDIENTES)
    )
    return [
        RegistroEnvio(
            id=aviso.id, estado=aviso.estado, motivo=aviso.motivo, estudiante=datos.get("estudiante", ""),
            representante=datos.get("representante", ""), materia=datos.get("materia", ""), tarea=datos.get("tarea"),
            numero=numero, mensaje=aviso.mensaje_final, puesto=aviso.atendida_por_puesto,
            numero_origen=aviso.numero_origen, usuario_id=aviso.enviada_por_usuario_id, atendida_en=aviso.atendida_en,
        )
        for aviso, numero, datos in filas
    ]


def _puesto(usuario: UsuarioToken) -> str:
    return "VICERRECTORADO" if "ADMIN" in usuario.roles else "SECRETARIA"


def _texto_preparado(sesion: Session, id_aviso: uuid.UUID) -> str | None:
    fila = sesion.execute(
        select(Plantilla.texto, EventoRecibido.datos, Notificacion.motivo)
        .join(Plantilla, Plantilla.id == Notificacion.plantilla_id)
        .join(EventoRecibido, EventoRecibido.id == Notificacion.evento_id)
        .where(Notificacion.id == id_aviso)
    ).first()
    return redactar_mensaje(*fila) if fila else None


def _cerrar(sesion: Session, id_aviso: uuid.UUID, version: int, **cambios: object) -> ResultadoEnvio:
    """Pasa un aviso PREPARADA a su estado final. Condicional: de dos personas a la vez solo entra una."""
    cambiados = sesion.execute(
        update(Notificacion)
        .where(Notificacion.id == id_aviso, Notificacion.version == version, Notificacion.estado == "PREPARADA",
               Notificacion.canal == WHATSAPP_ASISTIDO)
        .values(version=Notificacion.version + 1, **cambios)
        .execution_options(synchronize_session=False)
    ).rowcount
    if cambiados != 1:
        sesion.rollback()
        if sesion.get(Notificacion, id_aviso) is None:
            raise error_api(404, "NO_ENCONTRADO", "El aviso no existe.")
        raise error_api(409, "CONFLICTO_VERSION", "El aviso ya fue atendido o cambió. Vuelve a cargar la lista.")
    sesion.commit()
    return ResultadoEnvio(id=id_aviso, estado=str(cambios["estado"]), version=version + 1)


def _cuenta(usuario: UsuarioToken) -> uuid.UUID | None:
    try:
        return uuid.UUID(usuario.id)
    except ValueError:
        return None


@enrutador.post("/notificaciones/{id}/marcar-enviada-manual", response_model=ResultadoEnvio,
                response_model_by_alias=True, summary="Registrar que el aviso se envió por WhatsApp")
def marcar_enviada(id: uuid.UUID, solicitud: SolicitudEnviada, usuario: Personal, sesion: Sesion) -> ResultadoEnvio:
    puesto = _puesto(usuario)
    ahora = datetime.now(timezone.utc)
    # El vicerrectorado sin número propio envía desde el de secretaría
    origen = _vigente(sesion, puesto) or _vigente(sesion, "SECRETARIA")
    return _cerrar(sesion, id, solicitud.version, estado="ENVIADA_MANUAL", enviada_por_usuario_id=_cuenta(usuario),
                   enviada_en=ahora, atendida_en=ahora, atendida_por_puesto=puesto, numero_origen=origen,
                   mensaje_final=solicitud.mensaje or _texto_preparado(sesion, id))


@enrutador.post("/notificaciones/{id}/descartar", response_model=ResultadoEnvio, response_model_by_alias=True,
                summary="Quitar un aviso que no debe enviarse")
def descartar(id: uuid.UUID, solicitud: SolicitudEnvio, usuario: Personal, sesion: Sesion) -> ResultadoEnvio:
    return _cerrar(sesion, id, solicitud.version, estado="DESCARTADA", enviada_por_usuario_id=_cuenta(usuario),
                   atendida_en=datetime.now(timezone.utc), atendida_por_puesto=_puesto(usuario))


def _vigente(sesion: Session, puesto: str) -> str | None:
    return sesion.scalar(
        select(NumeroInstitucional.numero)
        .where(NumeroInstitucional.puesto == puesto)
        .order_by(NumeroInstitucional.id.desc())
        .limit(1)
    )


def _numeros(sesion: Session) -> NumerosRespuesta:
    return NumerosRespuesta(
        secretaria=_vigente(sesion, "SECRETARIA"), vicerrectorado=_vigente(sesion, "VICERRECTORADO"))


@enrutador.get("/numero-institucional", response_model=NumerosRespuesta, response_model_by_alias=True,
               summary="Números de WhatsApp de la institución")
def ver_numeros(usuario: Personal, sesion: Sesion, respuesta: Response) -> NumerosRespuesta:
    _sin_cache(respuesta)
    return _numeros(sesion)


@enrutador.put("/numero-institucional", response_model=NumerosRespuesta, response_model_by_alias=True,
               summary="Cambiar un número de la institución")
def cambiar_numero(solicitud: SolicitudNumero, usuario: Vicerrectorado, sesion: Sesion) -> NumerosRespuesta:
    numero = None
    if solicitud.numero and solicitud.numero.strip():
        try:
            numero = normalizar_whatsapp(solicitud.numero)
        except NumeroInvalido as error:
            raise error_api(400, "DATOS_INVALIDOS", "El número de WhatsApp no es válido.") from error
    elif solicitud.puesto == "SECRETARIA":
        raise error_api(400, "DATOS_INVALIDOS", "El número de secretaría es obligatorio: cámbialo, no lo quites.")
    if solicitud.numero_anterior != _vigente(sesion, solicitud.puesto):
        raise error_api(409, "CONFLICTO_VERSION", "El número cambió mientras lo editabas. Vuelve a cargarlo.")
    otro = "VICERRECTORADO" if solicitud.puesto == "SECRETARIA" else "SECRETARIA"
    if numero is not None and numero == _vigente(sesion, otro):
        raise error_api(400, "DATOS_INVALIDOS", "Ese número ya está registrado en el otro puesto.")
    sesion.add(NumeroInstitucional(
        puesto=solicitud.puesto, numero=numero, cambiado_por=_cuenta(usuario), cambiado_en=datetime.now(timezone.utc)))
    sesion.commit()
    return _numeros(sesion)
