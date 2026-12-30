"""Contactos de WhatsApp y consentimiento de los representantes (RF-29, RNF-05).

Endpoints /contactos del contrato openapi/ms-notificaciones.yaml. Quién ve qué se decide solo con el token: el
personal (ADMIN, SECRETARIA) ve todos los contactos y el REPRESENTANTE únicamente los suyos: aquellos cuyo
representante_usuario_id es la cuenta del token.
"""

import uuid
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt
from pydantic.alias_generators import to_camel
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.avisos import detener_confirmaciones, detener_pendientes, registrar_confirmacion
from app.consentimiento import en_utc, evaluar
from app.db import Contacto
from app.seguridad import UsuarioToken, error_api, requiere_roles
from app.sesion import obtener_sesion
from app.telefono import NumeroInvalido, normalizar_whatsapp

PERSONAL = ("ADMIN", "SECRETARIA")

enrutador = APIRouter(prefix="/contactos", tags=["Contactos y Consentimiento"])


class _Modelo(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class ContactoRespuesta(_Modelo):
    id: uuid.UUID
    representante_id: uuid.UUID
    representante_usuario_id: uuid.UUID | None
    estudiante_id: uuid.UUID
    whatsapp: str
    autoriza_avisos: bool
    fecha_autorizacion: datetime | None
    fecha_baja: datetime | None
    version: int


class SolicitudContacto(_Modelo):
    id: uuid.UUID | None = None
    representante_id: uuid.UUID
    representante_usuario_id: uuid.UUID
    estudiante_id: uuid.UUID
    whatsapp: str
    # Estricto: un consentimiento no se deduce de un 1 o de un "yes"
    autoriza_avisos: StrictBool


class SolicitudConsentimiento(_Modelo):
    autoriza_avisos: StrictBool
    version: Annotated[StrictInt, Field(ge=0)]


Sesion = Annotated[Session, Depends(obtener_sesion)]
UsuarioDelPersonal = Annotated[UsuarioToken, Depends(requiere_roles(*PERSONAL))]
UsuarioDeContactos = Annotated[UsuarioToken, Depends(requiere_roles(*PERSONAL, "REPRESENTANTE"))]


def _id_de(usuario: UsuarioToken) -> uuid.UUID | None:
    try:
        return uuid.UUID(usuario.id)
    except ValueError:
        return None


def _es_personal(usuario: UsuarioToken) -> bool:
    return any(rol in PERSONAL for rol in usuario.roles)


def _es_suyo(contacto: Contacto, usuario: UsuarioToken) -> bool:
    # Sin cuenta registrada no es de nadie: evita que None == None lo dé por propio
    propio = _id_de(usuario)
    return propio is not None and contacto.representante_usuario_id == propio


def _whatsapp_valido(numero: str) -> str:
    try:
        normalizado = normalizar_whatsapp(numero)
    except NumeroInvalido as error:
        # El mensaje de NumeroInvalido nunca incluye el número
        raise error_api(400, "VALIDACION", f"{error}.") from error
    if not normalizado.isascii():  # \d acepta dígitos de otros alfabetos; el contrato solo 0-9
        raise error_api(400, "VALIDACION", "El número solo puede llevar dígitos del 0 al 9.")
    return normalizado


@enrutador.get("", response_model=list[ContactoRespuesta], summary="Listar contactos de representantes")
def listar_contactos(
    usuario: UsuarioDeContactos,
    sesion: Sesion,
    respuesta: Response,
    representante_id: Annotated[uuid.UUID | None, Query(alias="representanteId")] = None,
    estudiante_id: Annotated[uuid.UUID | None, Query(alias="estudianteId")] = None,
) -> list[Contacto]:
    respuesta.headers.update({"Cache-Control": "no-store", "Pragma": "no-cache"})  # teléfonos: nada en cachés
    consulta = select(Contacto).order_by(Contacto.creado_en, Contacto.id)
    if not _es_personal(usuario):
        propio = _id_de(usuario)
        if propio is None:
            return []
        consulta = consulta.where(Contacto.representante_usuario_id == propio)
    if representante_id is not None:
        consulta = consulta.where(Contacto.representante_id == representante_id)
    if estudiante_id is not None:
        consulta = consulta.where(Contacto.estudiante_id == estudiante_id)
    return list(sesion.scalars(consulta))


@enrutador.post("", response_model=ContactoRespuesta, status_code=201, summary="Registrar contacto de WhatsApp")
def crear_contacto(solicitud: SolicitudContacto, usuario: UsuarioDelPersonal, sesion: Sesion) -> Contacto:
    whatsapp = _whatsapp_valido(solicitud.whatsapp)
    existentes = list(sesion.scalars(
        select(Contacto)
        .where(
            Contacto.representante_id == solicitud.representante_id,
            Contacto.estudiante_id == solicitud.estudiante_id,
        )
        .order_by(Contacto.creado_en.desc(), Contacto.id)
    ))
    if existentes and solicitud.id is None:
        return _reemplazar_contacto(sesion, existentes, solicitud, whatsapp, usuario)

    contacto = Contacto(
        id=solicitud.id or uuid.uuid4(),
        representante_id=solicitud.representante_id,
        representante_usuario_id=solicitud.representante_usuario_id,
        estudiante_id=solicitud.estudiante_id,
        whatsapp=whatsapp,
        autoriza_avisos=solicitud.autoriza_avisos,
        fecha_autorizacion=datetime.now(timezone.utc) if solicitud.autoriza_avisos else None,
        actualizado_por=_id_de(usuario),
        version=0,
    )
    if existentes and sesion.get(Contacto, contacto.id) is None:
        raise error_api(409, "CONFLICTO", "Ya hay un contacto de este representante para el estudiante.")
    sesion.add(contacto)
    try:
        sesion.flush()
    except IntegrityError as error:
        sesion.rollback()
        raise error_api(409, "CONFLICTO", "El contacto ya existe.") from error
    if solicitud.autoriza_avisos:
        registrar_confirmacion(sesion, contacto)
    sesion.commit()
    return contacto


def _reemplazar_contacto(
    sesion: Session,
    existentes: list[Contacto],
    solicitud: SolicitudContacto,
    whatsapp: str,
    usuario: UsuarioToken,
) -> Contacto:
    """Registrar otra vez el mismo representante y estudiante corrige el contacto: nunca quedan dos números activos."""
    ahora = datetime.now(timezone.utc)
    contacto, *sobrantes = existentes
    # Duplicados de antes de esta regla: se dan de baja para que no sigan recibiendo avisos
    for sobrante in sobrantes:
        if sobrante.autoriza_avisos:
            sobrante.autoriza_avisos = False
            sobrante.fecha_baja = ahora
            sobrante.actualizado_en = ahora
            sobrante.actualizado_por = _id_de(usuario)
            sobrante.version += 1
            detener_pendientes(sesion, sobrante)

    sin_cambios = (
        contacto.whatsapp == whatsapp
        and contacto.representante_usuario_id == solicitud.representante_usuario_id
        and evaluar(contacto).autorizado == solicitud.autoriza_avisos
    )
    if not sin_cambios:
        # Con un número nuevo, los avisos académicos pendientes siguen: el enlace y el envío usan el número vigente
        nueva_confirmacion = contacto.whatsapp != whatsapp or not evaluar(contacto).autorizado
        contacto.whatsapp = whatsapp
        contacto.representante_usuario_id = solicitud.representante_usuario_id
        contacto.autoriza_avisos = solicitud.autoriza_avisos
        if solicitud.autoriza_avisos:
            if contacto.fecha_baja is not None:
                ahora = max(ahora, en_utc(contacto.fecha_baja) + timedelta(microseconds=1))
            contacto.fecha_autorizacion = ahora
        else:
            contacto.fecha_baja = ahora
        contacto.actualizado_en = ahora
        contacto.actualizado_por = _id_de(usuario)
        contacto.version += 1
        sesion.flush()
        if not solicitud.autoriza_avisos:
            detener_pendientes(sesion, contacto)
        elif nueva_confirmacion:
            detener_confirmaciones(sesion, contacto)
            registrar_confirmacion(sesion, contacto)
    sesion.commit()
    return contacto


@enrutador.patch(
    "/{id}/consentimiento", response_model=ContactoRespuesta, summary="Otorgar o revocar el consentimiento"
)
def actualizar_consentimiento(
    id: uuid.UUID, solicitud: SolicitudConsentimiento, usuario: UsuarioDeContactos, sesion: Sesion
) -> Contacto:
    contacto = sesion.get(Contacto, id)
    # Un contacto ajeno responde igual que uno inexistente: no se revela que está registrado
    if contacto is None or not (_es_personal(usuario) or _es_suyo(contacto, usuario)):
        raise error_api(404, "NO_ENCONTRADO", "El contacto no existe.")
    conflicto = error_api(409, "CONFLICTO_VERSION", "El contacto cambió mientras lo editabas.")
    if contacto.version != solicitud.version:
        raise conflicto

    # Repetir lo que ya está vigente no reescribe la evidencia del consentimiento ni genera otra confirmación
    autorizado = evaluar(contacto).autorizado
    if (solicitud.autoriza_avisos and autorizado) or (
        not solicitud.autoriza_avisos and not autorizado and contacto.fecha_baja is not None
    ):
        return contacto

    ahora = datetime.now(timezone.utc)
    if solicitud.autoriza_avisos:
        # Con fechas iguales gana la baja (app/consentimiento.py): la nueva autorización debe quedar después
        if contacto.fecha_baja is not None:
            ahora = max(ahora, en_utc(contacto.fecha_baja) + timedelta(microseconds=1))
        fechas = {"fecha_autorizacion": ahora}
    else:
        fechas = {"fecha_baja": ahora}
    # Condicional por versión: de dos cambios simultáneos solo entra uno
    cambiados = sesion.execute(
        update(Contacto)
        .where(Contacto.id == id, Contacto.version == contacto.version)
        .values(
            autoriza_avisos=solicitud.autoriza_avisos,
            actualizado_en=ahora,
            actualizado_por=_id_de(usuario),
            version=Contacto.version + 1,
            **fechas,
        )
        .execution_options(synchronize_session=False)
    ).rowcount
    if cambiados != 1:
        sesion.rollback()
        raise conflicto
    sesion.refresh(contacto)
    if solicitud.autoriza_avisos:
        registrar_confirmacion(sesion, contacto)
    else:
        detener_pendientes(sesion, contacto)
    sesion.commit()
    return contacto
