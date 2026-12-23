"""Consumidor contra un RabbitMQ real: reintentos con espera, cola de errores e idempotencia (T1223-A).

Se omite si no hay RABBITMQ_TEST_URL. Cada prueba crea sus propias colas (con las esperas reducidas a 1 s),
así que no toca las colas de verdad y puede correr contra el RabbitMQ del stack o el del CI.
"""

import json
import os
from collections.abc import Iterator
from pathlib import Path
import threading
import time
from typing import Any
import uuid

import pika
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app import consumidor as c
from app.db import Base, EventoRecibido

URL = os.getenv("RABBITMQ_TEST_URL")
pytestmark = pytest.mark.skipif(not URL, reason="Sin RABBITMQ_TEST_URL: no hay RabbitMQ para esta prueba")

ESPERA_MS = 1000
LIMITE_S = 25


@pytest.fixture
def banco(monkeypatch: pytest.MonkeyPatch) -> Iterator[dict[str, Any]]:
    """Colas con nombre único y esperas de 1 s; las borra al terminar."""
    sufijo = uuid.uuid4().hex[:8]
    cola, errores, exchange = f"prueba.{sufijo}.avisos", f"prueba.{sufijo}.dlq", f"prueba.{sufijo}.eventos"
    esperas = tuple((f"{cola}.reintento.{n}", ESPERA_MS) for n in (1, 2, 3))
    monkeypatch.setattr(c, "COLA", cola)
    monkeypatch.setattr(c, "COLA_ERRORES", errores)
    monkeypatch.setattr(c, "EXCHANGE", exchange)
    monkeypatch.setattr(c, "COLAS_REINTENTO", esperas)
    conexion = pika.BlockingConnection(pika.URLParameters(URL))
    canal = conexion.channel()
    c.declarar_topologia(canal)
    yield {"canal": canal, "cola": cola, "errores": errores, "exchange": exchange, "esperas": esperas}
    for nombre in [cola, errores, *[n for n, _ in esperas]]:
        canal.queue_delete(nombre)
    canal.exchange_delete(exchange)
    conexion.close()


@pytest.fixture
def sesiones(tmp_path: Path) -> sessionmaker[Session]:
    motor = create_engine(f"sqlite:///{tmp_path / 'rabbit.db'}")
    Base.metadata.create_all(motor)
    return sessionmaker(bind=motor, expire_on_commit=False)


def publicar(banco: dict[str, Any], id_evento: uuid.UUID | str, cuerpo: bytes, clave: str = "academico.promedio_bajo") -> None:
    banco["canal"].basic_publish(
        banco["exchange"], clave, cuerpo,
        pika.BasicProperties(message_id=str(id_evento), content_type="application/json", delivery_mode=2),
    )


def esperar(condicion: Any) -> None:
    limite = time.monotonic() + LIMITE_S
    while time.monotonic() < limite:
        if condicion():
            return
        time.sleep(0.2)
    pytest.fail(f"No ocurrió en {LIMITE_S} s")


def mensajes_en(banco: dict[str, Any], cola: str) -> int:
    return banco["canal"].queue_declare(cola, passive=True).method.message_count


class Ejecucion:
    """Corre el consumidor en su hilo, como en el servicio, y lo detiene al salir."""

    def __init__(self, sesiones: sessionmaker[Session], manejador: Any) -> None:
        self.consumidor = c.Consumidor(URL, lambda: sesiones(), manejador)

    def __enter__(self) -> "Ejecucion":
        self.consumidor.iniciar()
        return self

    def __exit__(self, *_: Any) -> None:
        self.consumidor.detener()


def test_un_evento_se_procesa_una_vez_aunque_llegue_dos_veces(banco: dict[str, Any], sesiones: sessionmaker[Session]) -> None:
    id_evento, llamadas = uuid.uuid4(), []
    with Ejecucion(sesiones, lambda s, e: llamadas.append(e.id)):
        publicar(banco, id_evento, b'{"a": 1}')
        publicar(banco, id_evento, b'{"a": 1}')
        esperar(lambda: mensajes_en(banco, banco["cola"]) == 0 and len(llamadas) >= 1)
        time.sleep(1)
    assert llamadas == [id_evento]
    with sesiones() as sesion:
        assert sesion.get(EventoRecibido, id_evento).procesado is True


def test_un_evento_que_se_recupera_se_reintenta_y_no_llega_a_la_cola_de_errores(
    banco: dict[str, Any], sesiones: sessionmaker[Session]
) -> None:
    intentos: list[float] = []

    def manejador(_: Session, __: EventoRecibido) -> None:
        intentos.append(time.monotonic())
        if len(intentos) < 3:
            raise ConnectionError("la API de WhatsApp no responde")

    with Ejecucion(sesiones, manejador):
        publicar(banco, uuid.uuid4(), b'{"a": 1}')
        esperar(lambda: len(intentos) == 3)
        time.sleep(1.5)
    assert mensajes_en(banco, banco["errores"]) == 0
    # La espera entre intentos es real: la cola de espera retiene el mensaje su TTL
    assert intentos[1] - intentos[0] >= ESPERA_MS / 1000 * 0.8
    assert intentos[2] - intentos[1] >= ESPERA_MS / 1000 * 0.8


def test_un_evento_que_nunca_funciona_termina_en_la_cola_de_errores_con_su_motivo(
    banco: dict[str, Any], sesiones: sessionmaker[Session]
) -> None:
    llamadas = []

    def manejador(_: Session, evento: EventoRecibido) -> None:
        llamadas.append(evento.id)
        raise ConnectionError("detalle con datos personales")

    id_evento = uuid.uuid4()
    with Ejecucion(sesiones, manejador):
        publicar(banco, id_evento, b'{"a": 1}')
        esperar(lambda: mensajes_en(banco, banco["errores"]) == 1)
    assert len(llamadas) == len(c.COLAS_REINTENTO) + 1  # el intento inicial y 3 reintentos
    metodo, propiedades, cuerpo = banco["canal"].basic_get(banco["errores"], auto_ack=True)
    assert cuerpo == b'{"a": 1}'
    assert propiedades.message_id == str(id_evento)
    assert propiedades.headers[c.CABECERA_ERROR] == "ConnectionError"
    assert propiedades.headers[c.CABECERA_INTENTOS] == len(c.COLAS_REINTENTO) + 1
    assert propiedades.headers[c.CABECERA_TIPO] == "academico.promedio_bajo"
    for cola, _ in banco["esperas"]:
        assert mensajes_en(banco, cola) == 0


def test_un_mensaje_mal_formado_va_directo_a_la_cola_de_errores(banco: dict[str, Any], sesiones: sessionmaker[Session]) -> None:
    llamadas: list[Any] = []
    with Ejecucion(sesiones, lambda s, e: llamadas.append(e)):
        publicar(banco, "no-es-un-uuid", json.dumps({"a": 1}).encode())
        esperar(lambda: mensajes_en(banco, banco["errores"]) == 1)
    assert llamadas == []
