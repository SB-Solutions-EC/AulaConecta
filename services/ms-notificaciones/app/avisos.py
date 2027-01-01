"""Qué hace ms-notificaciones con cada evento de RabbitMQ (T1223-A, T1224-A, RF-29, RF-34).

1. `registrar_avisos` (dentro de la transacción del consumidor): por cada contacto del estudiante deja un aviso en
   el historial. Si el representante no autorizó (o se dio de baja) el aviso queda `SIN_AUTORIZACION` y no se
   prepara ningún mensaje. Solo escribe en la base: no llama a ninguna red.
2. `enviar_pendientes` (fuera de esa transacción): envía por el `Emisor` los avisos `EN_COLA`. Vuelve a comprobar el
   consentimiento y el número justo antes de cada envío y solo entonces llama al emisor.

El adaptador real de WhatsApp Cloud API es un `Emisor`; esta tarea deja la guarda lista delante de él.
"""

import logging
import re
import unicodedata
import uuid
from collections.abc import Callable, Mapping, Sequence
from contextlib import AbstractContextManager
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Protocol

from sqlalchemy import Select, select, update
from sqlalchemy.orm import Session

from app.antiduplicado import clave_antiduplicado_aviso
from app.consentimiento import evaluar
from app.consumidor import ErrorPermanente, nombre_error
from app.db import Contacto, EventoRecibido, Notificacion, Plantilla
from app.plantillas import VARIABLES_PERMITIDAS, datos_sensibles_en
from app.telefono import NumeroInvalido, normalizar_whatsapp

registro = logging.getLogger("uvicorn.error")

WHATSAPP_ASISTIDO = "WHATSAPP_ASISTIDO"
WHATSAPP_API = "WHATSAPP_API"
# Hoy solo el nivel 2: el nivel 3 se suma cuando exista el adaptador de WhatsApp Cloud API (T1221-A deja la configuración)
CANALES_ACTIVOS = (WHATSAPP_ASISTIDO,)
MOTIVO_POR_EVENTO = {
    "academico.promedio_bajo": "PROMEDIO_BAJO",
    "academico.tarea_baja": "TAREA_BAJA",
    "academico.falta_registrada": "FALTA_SIN_JUSTIFICAR",
}
CONFIRMACION = "CONFIRMACION_AUTORIZACION"
MAXIMO_INTENTOS_DE_ENVIO = 3
LIMITE_POR_PASADA = 50
_PERIODO = re.compile(r"^[A-Za-z0-9._-]{1,40}$")
# Meta rechaza saltos de línea, tabulaciones y 4 o más espacios seguidos dentro de una variable
_ESPACIOS_SEGUIDOS = re.compile(r"\s{4,}")
_ENLACE = re.compile(r"(?:https?://|www\.)", re.IGNORECASE)  # un nombre o una materia nunca llevan un enlace
# Control, formato (como el que invierte el sentido del texto) y separadores de línea o párrafo
_CATEGORIAS_PROHIBIDAS = {"Cc", "Cf", "Zl", "Zp"}
LARGO_MAXIMO_VARIABLE = 100

FabricaSesion = Callable[[], AbstractContextManager[Session]]


# Un evento publicado sin el nombre del docente (anterior a la migración 0006) no se pierde
DOCENTE_SIN_NOMBRE = "el docente"


class DatosDeAvisoInvalidos(ErrorPermanente):
    """El evento no trae lo que la plantilla necesita: reintentarlo no lo arregla."""


class Emisor(Protocol):
    """Puerto de envío (nivel 3). Devuelve el id del mensaje en el proveedor o lanza una excepción.

    Toda implementación debe tener un timeout: si vence después de que Meta aceptó el mensaje, el aviso se repite.
    """

    def enviar(self, numero: str, plantilla: str, variables: Sequence[str]) -> str: ...


@dataclass(frozen=True)
class DatosDelAviso:
    estudiante_id: uuid.UUID
    periodo: str
    # Orden de {{1}}, {{2}}… de la plantilla
    variables: tuple[str, ...]


def _variable_valida(valor: Any) -> bool:
    """Una cadena corta, sin caracteres de control y sin nada que el RNF-05 prohíba (notas, teléfonos, enlaces)."""
    if not isinstance(valor, str) or not 1 <= len(valor) <= LARGO_MAXIMO_VARIABLE:
        return False
    if any(unicodedata.category(caracter) in _CATEGORIAS_PROHIBIDAS for caracter in valor):
        return False
    return not _ESPACIOS_SEGUIDOS.search(valor) and not _ENLACE.search(valor) and not datos_sensibles_en(valor)


def leer_datos_del_aviso(motivo: str, datos: Mapping[str, Any]) -> DatosDelAviso:
    """Valida el cuerpo del evento: id del estudiante, periodo y una cadena por cada variable de la plantilla."""
    try:
        estudiante_id = uuid.UUID(str(datos.get("estudianteId")))
    except ValueError as error:
        raise DatosDeAvisoInvalidos("estudianteId no es un UUID") from error
    periodo = datos.get("periodo")
    if not isinstance(periodo, str) or not _PERIODO.match(periodo):
        raise DatosDeAvisoInvalidos("periodo inválido")
    periodo = periodo.upper()  # "2026-t1" y "2026-T1" son el mismo periodo para el antiduplicado
    variables = []
    for numero, nombre in sorted(VARIABLES_PERMITIDAS[motivo].items()):
        valor = datos.get(nombre)
        if valor is None and nombre == "docente":
            valor = DOCENTE_SIN_NOMBRE
        if not _variable_valida(valor):
            raise DatosDeAvisoInvalidos(f"falta o es inválida la variable {numero} ({nombre})")
        variables.append(valor)
    return DatosDelAviso(estudiante_id, periodo, tuple(variables))


def _id_de_tarea(datos: Mapping[str, Any]) -> uuid.UUID:
    try:
        return uuid.UUID(str(datos.get("tareaId")))
    except ValueError as error:
        raise DatosDeAvisoInvalidos("tareaId no es un UUID") from error


def _estado_inicial(contacto: Contacto, canal: str) -> tuple[str, str | None]:
    """Estado y motivo con que nace el aviso. Sin autorización completa, nada se prepara ni se envía."""
    veredicto = evaluar(contacto)
    if not veredicto.autorizado:
        return "SIN_AUTORIZACION", veredicto.motivo
    try:
        normalizar_whatsapp(contacto.whatsapp)
    except NumeroInvalido:
        return "FALLIDA", "El número de WhatsApp no es válido"
    return ("PREPARADA" if canal == WHATSAPP_ASISTIDO else "EN_COLA"), None


def _contactos_del_aviso(datos_evento: Mapping[str, Any], estudiante_id: uuid.UUID) -> Select[Any]:
    """Contactos del estudiante; si el evento va dirigido a un representante (`representanteId`), solo los suyos."""
    consulta = select(Contacto).where(Contacto.estudiante_id == estudiante_id).order_by(Contacto.creado_en, Contacto.id)
    if "representanteId" not in datos_evento:
        return consulta
    try:
        representante_id = uuid.UUID(str(datos_evento["representanteId"]))
    except ValueError as error:
        raise DatosDeAvisoInvalidos("representanteId no es un UUID") from error
    return consulta.where(Contacto.representante_id == representante_id)


def registrar_avisos(sesion: Session, evento: EventoRecibido, canales: Sequence[str] = CANALES_ACTIVOS) -> int:
    """Deja un aviso por contacto y canal. Devuelve cuántos nuevos creó (RF-34: uno por motivo y periodo)."""
    motivo = MOTIVO_POR_EVENTO[evento.tipo]
    datos = leer_datos_del_aviso(motivo, evento.datos)
    plantilla = sesion.scalar(select(Plantilla).where(Plantilla.codigo == motivo, Plantilla.activa.is_(True)))
    if plantilla is None:
        raise LookupError(f"No hay plantilla activa para {motivo}")
    creados = 0
    materia = str(evento.datos.get("materia", ""))
    if motivo == "TAREA_BAJA":
        # Un aviso por tarea: dos tareas bajas de la misma materia son dos novedades distintas
        materia = f"{materia} {_id_de_tarea(evento.datos)}"
    dia = evento.datos.get("dia") or evento.datos.get("fecha")
    for contacto in sesion.scalars(_contactos_del_aviso(evento.datos, datos.estudiante_id)):
        for canal in canales:
            clave = clave_antiduplicado_aviso(
                contacto.id,
                canal,
                motivo,
                estudiante_id=datos.estudiante_id,
                materia=materia,
                periodo=datos.periodo,
                dia=dia,
            )
            if sesion.scalar(select(Notificacion.id).where(Notificacion.clave_antiduplicado == clave)) is not None:
                continue
            estado, razon = _estado_inicial(contacto, canal)
            sesion.add(Notificacion(
                contacto_id=contacto.id, plantilla_id=plantilla.id, evento_id=evento.id, canal=canal,
                motivo=motivo, clave_antiduplicado=clave, estado=estado, motivo_fallo=razon,
            ))
            creados += 1
    return creados


def registrar_confirmacion(sesion: Session, contacto: Contacto, canales: Sequence[str] = CANALES_ACTIVOS) -> None:
    """Deja el aviso inicial de una autorización (RF-29): uno por canal y por cada vez que se autoriza."""
    plantilla = sesion.scalar(select(Plantilla).where(Plantilla.codigo == CONFIRMACION, Plantilla.activa.is_(True)))
    if plantilla is None:
        raise LookupError(f"No hay plantilla activa para {CONFIRMACION}")
    for canal in canales:
        # La versión del contacto hace de periodo: volver a autorizar tras una baja genera otra confirmación
        clave = clave_antiduplicado_aviso(
            contacto.id, canal, CONFIRMACION,
            estudiante_id=contacto.estudiante_id, materia="consentimiento", periodo=f"v{contacto.version}",
        )
        estado, razon = _estado_inicial(contacto, canal)
        sesion.add(Notificacion(
            contacto_id=contacto.id, plantilla_id=plantilla.id, canal=canal, motivo=CONFIRMACION,
            clave_antiduplicado=clave, estado=estado, motivo_fallo=razon,
        ))


def detener_confirmaciones(sesion: Session, contacto: Contacto) -> None:
    """Al cambiar el número, la confirmación anterior se sustituye por una nueva."""
    sesion.execute(
        update(Notificacion)
        .where(
            Notificacion.contacto_id == contacto.id,
            Notificacion.motivo == CONFIRMACION,
            Notificacion.estado.in_(("PREPARADA", "EN_COLA")),
        )
        .values(estado="SIN_AUTORIZACION", motivo_fallo="El número cambió", version=Notificacion.version + 1)
        .execution_options(synchronize_session=False)
    )


def detener_pendientes(sesion: Session, contacto: Contacto) -> None:
    """Al darse de baja, lo que aún no salió queda SIN_AUTORIZACION. Lo que está ENVIANDO ya no se puede detener."""
    sesion.execute(
        update(Notificacion)
        .where(Notificacion.contacto_id == contacto.id, Notificacion.estado.in_(("PREPARADA", "EN_COLA")))
        .values(estado="SIN_AUTORIZACION", motivo_fallo=evaluar(contacto).motivo, version=Notificacion.version + 1)
        .execution_options(synchronize_session=False)
    )


def manejar_evento(sesion: Session, evento: EventoRecibido) -> None:
    """Manejador del consumidor de RabbitMQ."""
    creados = registrar_avisos(sesion, evento)
    registro.info("Evento %s (%s): %s avisos registrados", evento.id, evento.tipo, creados)


# --- envío por el nivel 3 -----------------------------------------------------------------------------------------


def _cerrar(aviso: Notificacion, estado: str, razon: str | None, id_proveedor: str | None = None) -> str:
    aviso.estado, aviso.motivo_fallo = estado, razon
    if id_proveedor is not None:
        aviso.id_mensaje_proveedor, aviso.enviada_en = id_proveedor, datetime.now(timezone.utc)
    return estado


def _tomar(sesion: Session, aviso_id: uuid.UUID) -> tuple[str, str, tuple[str, ...]] | str:
    """Comprueba y reserva un aviso. Devuelve (número, plantilla en Meta, variables) o el estado en que quedó."""
    aviso = sesion.get(Notificacion, aviso_id)
    if aviso is None or aviso.estado != "EN_COLA":
        return "omitido"
    contacto = sesion.get(Contacto, aviso.contacto_id)
    veredicto = evaluar(contacto)
    if not veredicto.autorizado:  # pudo darse de baja después de que se registró el aviso
        return _cerrar(aviso, "SIN_AUTORIZACION", veredicto.motivo)
    try:
        numero = normalizar_whatsapp(contacto.whatsapp)
    except NumeroInvalido:
        return _cerrar(aviso, "FALLIDA", "El número de WhatsApp no es válido")
    plantilla = sesion.get(Plantilla, aviso.plantilla_id)
    evento = sesion.get(EventoRecibido, aviso.evento_id) if aviso.evento_id else None
    if plantilla is None or plantilla.nombre_meta is None or evento is None:
        return _cerrar(aviso, "FALLIDA", "Falta la plantilla o el evento del aviso")
    try:
        variables = leer_datos_del_aviso(aviso.motivo, evento.datos).variables
    except DatosDeAvisoInvalidos:
        return _cerrar(aviso, "FALLIDA", "El evento no trae los datos de la plantilla")
    if aviso.intentos >= MAXIMO_INTENTOS_DE_ENVIO:
        return _cerrar(aviso, "FALLIDA", "Se agotaron los intentos de envío")
    # Reserva con versión y paso a ENVIANDO: si otra instancia tomó el aviso antes, esta no lo envía, y mientras
    # está ENVIANDO nadie más lo toma
    tomado = sesion.execute(
        update(Notificacion)
        .where(Notificacion.id == aviso_id, Notificacion.estado == "EN_COLA", Notificacion.version == aviso.version)
        .values(estado="ENVIANDO", intentos=Notificacion.intentos + 1, version=Notificacion.version + 1)
    ).rowcount
    return (numero, plantilla.nombre_meta, variables) if tomado == 1 else "omitido"


def enviar_pendientes(fabrica_sesion: FabricaSesion, emisor: Emisor, canal: str = WHATSAPP_API) -> dict[str, int]:
    """Una pasada de envío. El emisor se llama fuera de toda transacción y solo con consentimiento vigente."""
    cuenta: dict[str, int] = {}
    with fabrica_sesion() as sesion:
        pendientes = sesion.scalars(
            select(Notificacion.id)
            .where(Notificacion.canal == canal, Notificacion.estado == "EN_COLA")
            .order_by(Notificacion.creada_en)
            .limit(LIMITE_POR_PASADA)
        ).all()
    for aviso_id in pendientes:
        with fabrica_sesion() as sesion, sesion.begin():
            listo = _tomar(sesion, aviso_id)
        if isinstance(listo, str):
            resultado = listo
        else:
            numero, plantilla, variables = listo
            resultado = _enviar_y_registrar(fabrica_sesion, emisor, aviso_id, numero, plantilla, variables)
        cuenta[resultado] = cuenta.get(resultado, 0) + 1
    return cuenta


def _enviar_y_registrar(
    fabrica_sesion: FabricaSesion, emisor: Emisor, aviso_id: uuid.UUID, numero: str, plantilla: str, variables: tuple[str, ...]
) -> str:
    try:
        id_proveedor, fallo = emisor.enviar(numero, plantilla, variables), None
    except Exception as error:  # noqa: BLE001 - cualquier fallo del proveedor se reintenta en la siguiente pasada
        id_proveedor, fallo = None, nombre_error(error)
    with fabrica_sesion() as sesion, sesion.begin():
        aviso = sesion.get(Notificacion, aviso_id)
        if fallo is None:
            estado, razon = "ENVIADA", None
        else:
            definitivo = aviso.intentos >= MAXIMO_INTENTOS_DE_ENVIO
            # De la excepción solo se guarda la clase: su texto puede traer datos personales
            estado, razon = ("FALLIDA" if definitivo else "EN_COLA"), f"Falló el envío: {fallo}"
        valores: dict[str, Any] = {"estado": estado, "motivo_fallo": razon, "version": Notificacion.version + 1}
        if id_proveedor is not None:
            valores.update(id_mensaje_proveedor=id_proveedor, enviada_en=datetime.now(timezone.utc))
        # Solo cierra lo que sigue ENVIANDO: nada pisa un resultado ya registrado
        cerrado = sesion.execute(
            update(Notificacion).where(Notificacion.id == aviso_id, Notificacion.estado == "ENVIANDO").values(**valores)
        ).rowcount
    return estado if cerrado == 1 else "omitido"
