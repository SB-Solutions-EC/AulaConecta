"""Consumidor de eventos de RabbitMQ con reintentos y cola de errores (T1223-A, RF-34, RF-35).

Camino de un mensaje de `notificaciones.avisos`:

1. Se valida (JSON, id de evento, tipo conocido). Si está mal formado **nunca** va a mejorar al
   reintentarlo: pasa directo a la cola de errores (`notificaciones.avisos.dlq`).
2. Se guarda en `evento_recibido` y se ejecuta el manejador en **una sola transacción**. Si el evento
   ya estaba procesado (la entrega se repitió) se confirma sin hacer nada: es la idempotencia.
3. Solo después del `commit` se confirma el mensaje (`ack`). Si el proceso muere antes, RabbitMQ lo
   vuelve a entregar y el paso 2 lo reconoce como duplicado.
4. Si falla, el mensaje sale hacia una cola de espera con TTL (10 s, 1 min y 5 min) que lo devuelve a
   la cola principal. Con 3 reintentos agotados va a la cola de errores con el motivo en una cabecera.

Hilo y conexión: todo el trabajo con el canal ocurre en un solo hilo (pika no es seguro entre hilos).
Un manejador largo (llamadas de red) detendría los latidos de la conexión y expondría el evento a una entrega
doble; por eso el manejador solo debe escribir en la base (outbox) y el envío va fuera de este hilo.
Si la base está caída el mensaje no gasta reintentos: se devuelve a la cola y el consumidor se reconecta.
Los registros llevan el id y el tipo del evento, nunca su contenido: trae nombres de menores.
"""

import json
import logging
import threading
import uuid
from collections.abc import Callable
from contextlib import AbstractContextManager
from dataclasses import dataclass
from typing import Any

import pika
from pika.exceptions import AMQPError
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session

from app.db import EventoRecibido
from app.metricas import CONSUMIDOR_CONECTADO, EVENTOS_CONSUMIDOS

registro = logging.getLogger("uvicorn.error")

EXCHANGE = "aulaconecta.eventos"
COLA = "notificaciones.avisos"
COLA_ERRORES = "notificaciones.avisos.dlq"
# (nombre, espera en milisegundos): la espera crece con cada fallo (backoff)
COLAS_REINTENTO = (
    ("notificaciones.avisos.reintento.1", 10_000),
    ("notificaciones.avisos.reintento.2", 60_000),
    ("notificaciones.avisos.reintento.3", 300_000),
)
TIPOS_DE_EVENTO = ("academico.promedio_bajo", "academico.falta_registrada", "academico.tarea_baja")

CABECERA_INTENTOS = "x-intentos"
CABECERA_TIPO = "x-tipo"
CABECERA_ERROR = "x-error"
TAMANO_MAXIMO = 64 * 1024
PRECARGA = 5
ESPERAS_RECONEXION = (1, 2, 5, 10, 30)

FabricaSesion = Callable[[], AbstractContextManager[Session]]
Manejador = Callable[[Session, EventoRecibido], None]


class ErrorPermanente(Exception):
    """El mensaje no se puede procesar nunca: reintentar solo lo repetiría."""


@dataclass(frozen=True)
class Mensaje:
    id: uuid.UUID
    tipo: str
    datos: dict[str, Any]
    intentos: int


def definiciones_de_topologia() -> dict[str, Any]:
    """Colas y enlaces de la topología. Es la única definición: RabbitMQ no carga un archivo de definiciones."""
    colas: dict[str, dict[str, Any]] = {
        COLA_ERRORES: {"x-queue-type": "classic"},
        COLA: {
            "x-queue-type": "classic",
            "x-dead-letter-exchange": "",
            "x-dead-letter-routing-key": COLA_ERRORES,
        },
    }
    for nombre, espera in COLAS_REINTENTO:
        colas[nombre] = {
            "x-queue-type": "classic",
            "x-message-ttl": espera,
            "x-dead-letter-exchange": "",
            "x-dead-letter-routing-key": COLA,
        }
    return {"exchange": EXCHANGE, "colas": colas, "enlaces": TIPOS_DE_EVENTO}


def declarar_topologia(canal: Any) -> None:
    """Crea el exchange, las colas y los enlaces. Es idempotente si los argumentos coinciden."""
    definiciones = definiciones_de_topologia()
    canal.exchange_declare(exchange=EXCHANGE, exchange_type="topic", durable=True)
    for nombre, argumentos in definiciones["colas"].items():
        canal.queue_declare(queue=nombre, durable=True, arguments=argumentos)
    for tipo in TIPOS_DE_EVENTO:
        canal.queue_bind(queue=COLA, exchange=EXCHANGE, routing_key=tipo)


def leer_mensaje(clave: str, propiedades: Any, cuerpo: bytes) -> Mensaje:
    """Valida y convierte lo que llegó. Lanza ErrorPermanente si está mal formado."""
    # x-tipo y x-intentos solo valen si el mensaje vuelve de una cola de espera (llega con la clave de la cola
    # principal). En la primera entrega los pondría el publicador, que no es de fiar para eso
    cabeceras = (propiedades.headers or {}) if clave == COLA else {}
    tipo = cabeceras.get(CABECERA_TIPO) or clave
    if tipo not in TIPOS_DE_EVENTO:
        raise ErrorPermanente("tipo de evento desconocido")
    if len(cuerpo) > TAMANO_MAXIMO:
        raise ErrorPermanente("el mensaje es demasiado grande")
    try:
        id_evento = uuid.UUID(str(propiedades.message_id))
    except ValueError as error:
        raise ErrorPermanente("message_id no es un UUID") from error
    try:
        datos = json.loads(cuerpo)
    except (ValueError, RecursionError) as error:
        # RecursionError: un JSON anidado miles de veces cabe en 64 KB y no es un ValueError
        raise ErrorPermanente("el cuerpo no es JSON") from error
    if not isinstance(datos, dict):
        raise ErrorPermanente("el cuerpo debe ser un objeto JSON")
    intentos = cabeceras.get(CABECERA_INTENTOS, 0)
    return Mensaje(id_evento, tipo, datos, intentos if isinstance(intentos, int) and intentos >= 0 else 0)


def procesar(fabrica_sesion: FabricaSesion, mensaje: Mensaje, manejador: Manejador) -> bool:
    """Guarda el evento y corre el manejador en una transacción. False si ya estaba procesado."""
    try:
        with fabrica_sesion() as sesion, sesion.begin():
            evento = sesion.get(EventoRecibido, mensaje.id)
            if evento is not None and evento.procesado:
                return False
            if evento is None:
                evento = EventoRecibido(id=mensaje.id, tipo=mensaje.tipo, datos=mensaje.datos)
                sesion.add(evento)
                # Se envía ya: otra réplica con el mismo evento espera aquí (clave primaria) en vez de repetir el manejador
                sesion.flush()
            manejador(sesion, evento)
            evento.procesado = True
    except IntegrityError:
        # Otra réplica guardó el mismo evento a la vez. Solo es un duplicado si de verdad quedó procesado;
        # un error de integridad del manejador no puede perder el evento en silencio
        if not _ya_procesado(fabrica_sesion, mensaje.id):
            raise
        return False
    return True


def _ya_procesado(fabrica_sesion: FabricaSesion, id_evento: uuid.UUID) -> bool:
    with fabrica_sesion() as sesion:
        evento = sesion.get(EventoRecibido, id_evento)
        return evento is not None and evento.procesado


def nombre_error(error: BaseException) -> str:
    """Solo la clase del error: el texto puede traer datos personales."""
    return type(error).__name__[:100]


class Consumidor:
    """Un hilo que consume `notificaciones.avisos`, se reconecta solo y se detiene limpio."""

    def __init__(self, url: str, fabrica_sesion: FabricaSesion, manejador: Manejador) -> None:
        self._url = url
        self._fabrica_sesion = fabrica_sesion
        self._manejador = manejador
        self._detener = threading.Event()
        self._hilo: threading.Thread | None = None

    def iniciar(self) -> None:
        self._hilo = threading.Thread(target=self.ejecutar, name="consumidor-rabbitmq", daemon=True)
        self._hilo.start()

    def detener(self, espera: float = 10) -> None:
        self._detener.set()
        if self._hilo is not None:
            self._hilo.join(espera)

    def ejecutar(self) -> None:
        """Conecta y consume; ante un corte reintenta con espera creciente hasta que lo detengan."""
        fallos = 0
        while not self._detener.is_set():
            try:
                self._consumir_una_conexion()
                fallos = 0
            except Exception as error:  # noqa: BLE001 - el hilo no puede morir en silencio
                CONSUMIDOR_CONECTADO.set(0)
                espera = ESPERAS_RECONEXION[min(fallos, len(ESPERAS_RECONEXION) - 1)]
                fallos += 1
                # Un corte de RabbitMQ o de la base es esperable: aviso. Cualquier otra cosa es un error de código o de configuración
                if isinstance(error, (AMQPError, OSError, OperationalError)):
                    registro.warning("Consumidor detenido (%s); reintento en %s s", nombre_error(error), espera)
                else:
                    registro.exception("Error inesperado del consumidor; reintento en %s s", espera)
                self._detener.wait(espera)

    def _consumir_una_conexion(self) -> None:
        parametros = pika.URLParameters(self._url)
        parametros.socket_timeout = 10
        parametros.blocked_connection_timeout = 30
        with pika.BlockingConnection(parametros) as conexion:
            canal = conexion.channel()
            canal.confirm_delivery()
            canal.basic_qos(prefetch_count=PRECARGA)
            declarar_topologia(canal)
            registro.info("Consumidor de RabbitMQ conectado a %s", COLA)
            CONSUMIDOR_CONECTADO.set(1)
            # inactivity_timeout permite revisar la señal de parada sin esperar un mensaje
            for entrega, propiedades, cuerpo in canal.consume(COLA, inactivity_timeout=1):
                if self._detener.is_set():
                    break
                if entrega is not None:
                    self.atender(canal, entrega, propiedades, cuerpo)

    def atender(self, canal: Any, entrega: Any, propiedades: Any, cuerpo: bytes) -> None:
        """Procesa un mensaje y lo confirma, lo manda a esperar o lo manda a la cola de errores."""
        try:
            mensaje = leer_mensaje(entrega.routing_key, propiedades, cuerpo)
        except ErrorPermanente as error:
            self._a_cola_errores(canal, entrega, propiedades, cuerpo, str(error), 0)
            return
        try:
            nuevo = procesar(self._fabrica_sesion, mensaje, self._manejador)
        except ErrorPermanente as error:
            # El manejador dice que el evento no sirve (le faltan datos): reintentar no lo arregla
            self._a_cola_errores(canal, entrega, propiedades, cuerpo, str(error), mensaje.intentos, mensaje.tipo)
            return
        except OperationalError:
            # La base no responde: no es culpa del mensaje y no gasta reintentos. Sin ack, al cerrarse la
            # conexión RabbitMQ lo devuelve a la cola y se reconecta con espera creciente
            raise
        except Exception as error:  # noqa: BLE001 - cualquier fallo del manejador o de la base se reintenta
            self._tras_un_fallo(canal, entrega, propiedades, cuerpo, mensaje, error)
            return
        # El ack va al final, ya con el commit hecho
        canal.basic_ack(entrega.delivery_tag)
        resultado = "procesado" if nuevo else "duplicado"
        EVENTOS_CONSUMIDOS.labels(resultado).inc()
        registro.info("Evento %s (%s): %s", mensaje.id, mensaje.tipo, resultado)

    def _tras_un_fallo(
        self, canal: Any, entrega: Any, propiedades: Any, cuerpo: bytes, mensaje: Mensaje, error: Exception
    ) -> None:
        intentos = mensaje.intentos + 1
        motivo = nombre_error(error)
        if intentos > len(COLAS_REINTENTO):
            registro.error("Evento %s (%s) agotó los reintentos: %s", mensaje.id, mensaje.tipo, motivo)
            self._a_cola_errores(canal, entrega, propiedades, cuerpo, motivo, intentos, mensaje.tipo)
            return
        cola, espera = COLAS_REINTENTO[intentos - 1]
        registro.warning(
            "Evento %s (%s) falló (%s); reintento %s de %s en %s s",
            mensaje.id, mensaje.tipo, motivo, intentos, len(COLAS_REINTENTO), espera // 1000,
        )
        self._reenviar(canal, cola, propiedades, cuerpo, mensaje.tipo, intentos, motivo)
        canal.basic_ack(entrega.delivery_tag)
        EVENTOS_CONSUMIDOS.labels("reintento").inc()

    def _a_cola_errores(
        self, canal: Any, entrega: Any, propiedades: Any, cuerpo: bytes, motivo: str, intentos: int,
        tipo: str | None = None,
    ) -> None:
        # No se registra el message_id: aún puede no estar validado y traer saltos de línea
        registro.error("Mensaje a la cola de errores: %s", motivo[:100])
        self._reenviar(canal, COLA_ERRORES, propiedades, cuerpo, tipo or entrega.routing_key, intentos, motivo)
        canal.basic_ack(entrega.delivery_tag)
        EVENTOS_CONSUMIDOS.labels("error").inc()

    @staticmethod
    def _reenviar(canal: Any, cola: str, propiedades: Any, cuerpo: bytes, tipo: str, intentos: int, motivo: str) -> None:
        """Publica con confirmación del broker antes de que el llamador confirme el original."""
        cabeceras = dict(propiedades.headers or {})
        cabeceras.update({CABECERA_INTENTOS: intentos, CABECERA_TIPO: tipo, CABECERA_ERROR: motivo[:100]})
        canal.basic_publish(
            exchange="",
            routing_key=cola,
            body=cuerpo,
            properties=pika.BasicProperties(
                content_type="application/json",
                delivery_mode=2,
                message_id=propiedades.message_id,
                correlation_id=propiedades.correlation_id,
                headers=cabeceras,
            ),
            mandatory=True,
        )
