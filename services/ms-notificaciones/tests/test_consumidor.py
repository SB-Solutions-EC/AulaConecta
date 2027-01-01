"""Consumidor de RabbitMQ: validación, idempotencia, reintentos y cola de errores (T1223-A).

Usa un canal falso y SQLite: lo que prueba es la decisión del consumidor, no el broker.
La prueba contra un RabbitMQ real está en test_consumidor_rabbitmq.py.
"""

import json
from dataclasses import dataclass, field
from pathlib import Path
from types import SimpleNamespace
from typing import Any
import uuid

from pika.exceptions import AMQPConnectionError
import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session, sessionmaker

from app import consumidor as c
from app.db import Base, EventoRecibido
from app.metricas import EVENTOS_CONSUMIDOS

TIPO = "academico.promedio_bajo"


@dataclass
class CanalFalso:
    """Registra en orden lo que el consumidor le pide al broker."""

    eventos: list[tuple[str, Any]] = field(default_factory=list)

    def basic_ack(self, delivery_tag: int) -> None:
        self.eventos.append(("ack", delivery_tag))

    def basic_publish(self, exchange: str, routing_key: str, body: bytes, properties: Any, mandatory: bool) -> None:
        assert exchange == ""
        assert mandatory, "sin mandatory, un destino inexistente perdería el mensaje en silencio"
        self.eventos.append(("publish", {"cola": routing_key, "cuerpo": body, "cabeceras": properties.headers,
                                         "message_id": properties.message_id, "persistente": properties.delivery_mode == 2}))

    def publicados(self) -> list[dict[str, Any]]:
        return [e[1] for e in self.eventos if e[0] == "publish"]


def propiedades(id_evento: uuid.UUID | str | None = None, cabeceras: dict[str, Any] | None = None) -> Any:
    return SimpleNamespace(message_id=str(id_evento or uuid.uuid4()), headers=cabeceras, correlation_id=None)


def entrega(clave: str = TIPO, etiqueta: int = 7) -> Any:
    return SimpleNamespace(routing_key=clave, delivery_tag=etiqueta)


CUERPO = json.dumps({"estudianteId": str(uuid.uuid4()), "materia": "Matemática"}).encode()


@pytest.fixture
def sesiones(tmp_path: Path) -> sessionmaker[Session]:
    motor = create_engine(f"sqlite:///{tmp_path / 'eventos.db'}")
    Base.metadata.create_all(motor)
    return sessionmaker(bind=motor, expire_on_commit=False)


def consumidor_con(sesiones: sessionmaker[Session], manejador: Any = None) -> c.Consumidor:
    return c.Consumidor("amqp://sin-uso", lambda: sesiones(), manejador or (lambda sesion, evento: None))


def total_eventos(sesiones: sessionmaker[Session]) -> int:
    with sesiones() as sesion:
        return sesion.scalar(select(func.count()).select_from(EventoRecibido)) or 0


def contador(resultado: str) -> float:
    return EVENTOS_CONSUMIDOS.labels(resultado)._value.get()


# --- validación del mensaje -----------------------------------------------------------------


def test_lee_un_mensaje_valido() -> None:
    id_evento = uuid.uuid4()
    mensaje = c.leer_mensaje(TIPO, propiedades(id_evento), CUERPO)
    assert (mensaje.id, mensaje.tipo, mensaje.intentos) == (id_evento, TIPO, 0)


def test_tras_un_reintento_el_tipo_y_los_intentos_vienen_de_las_cabeceras() -> None:
    # Al volver de la cola de espera la clave de enrutamiento es la de la cola, no la del evento
    cabeceras = {c.CABECERA_TIPO: "academico.falta_registrada", c.CABECERA_INTENTOS: 2}
    mensaje = c.leer_mensaje(c.COLA, propiedades(cabeceras=cabeceras), CUERPO)
    assert (mensaje.tipo, mensaje.intentos) == ("academico.falta_registrada", 2)


def test_las_cabeceras_del_publicador_no_se_toman_en_la_primera_entrega() -> None:
    # Un publicador que pone x-intentos alto mandaría el mensaje a la cola de errores al primer fallo
    cabeceras = {c.CABECERA_TIPO: "academico.falta_registrada", c.CABECERA_INTENTOS: 99}
    mensaje = c.leer_mensaje(TIPO, propiedades(cabeceras=cabeceras), CUERPO)
    assert (mensaje.tipo, mensaje.intentos) == (TIPO, 0)


@pytest.mark.parametrize(
    ("clave", "props", "cuerpo"),
    [
        ("academico.otra_cosa", propiedades(), CUERPO),
        (TIPO, SimpleNamespace(message_id=None, headers=None), CUERPO),
        (TIPO, propiedades("no-es-uuid"), CUERPO),
        (TIPO, propiedades(), b"{no es json"),
        (TIPO, propiedades(), b"[1, 2]"),
        (TIPO, propiedades(), b"[" * 30_000 + b"]" * 30_000),  # JSON anidado: RecursionError
        (TIPO, propiedades(), b"{}" + b" " * (c.TAMANO_MAXIMO + 1)),
    ],
    ids=["tipo", "sin id", "id inválido", "no json", "no objeto", "anidado", "demasiado grande"],
)
def test_un_mensaje_mal_formado_es_error_permanente(clave: str, props: Any, cuerpo: bytes) -> None:
    with pytest.raises(c.ErrorPermanente):
        c.leer_mensaje(clave, props, cuerpo)


def test_unas_cabeceras_de_intentos_raras_no_rompen_el_conteo() -> None:
    for valor in ("tres", -4, None, 2.5):
        mensaje = c.leer_mensaje(TIPO, propiedades(cabeceras={c.CABECERA_INTENTOS: valor}), CUERPO)
        assert mensaje.intentos == 0


# --- idempotencia ---------------------------------------------------------------------------


def test_procesa_una_vez_y_reconoce_el_duplicado(sesiones: sessionmaker[Session]) -> None:
    llamadas: list[uuid.UUID] = []
    mensaje = c.Mensaje(uuid.uuid4(), TIPO, {"a": 1}, 0)

    def manejador(_: Session, evento: EventoRecibido) -> None:
        llamadas.append(evento.id)

    assert c.procesar(lambda: sesiones(), mensaje, manejador) is True
    assert c.procesar(lambda: sesiones(), mensaje, manejador) is False
    assert llamadas == [mensaje.id]
    with sesiones() as sesion:
        assert sesion.get(EventoRecibido, mensaje.id).procesado is True


def test_si_el_manejador_falla_no_queda_nada_guardado(sesiones: sessionmaker[Session]) -> None:
    def manejador(_: Session, __: EventoRecibido) -> None:
        raise RuntimeError("falla")

    with pytest.raises(RuntimeError):
        c.procesar(lambda: sesiones(), c.Mensaje(uuid.uuid4(), TIPO, {}, 0), manejador)
    assert total_eventos(sesiones) == 0  # el reintento empieza limpio


def test_dos_replicas_con_el_mismo_evento_no_lo_procesan_dos_veces(sesiones: sessionmaker[Session]) -> None:
    """La otra réplica guarda y termina el evento justo después de que esta lo buscó y no lo vio."""
    mensaje = c.Mensaje(uuid.uuid4(), TIPO, {}, 0)
    llamadas: list[str] = []

    class SesionConCarrera(Session):
        def get(self, *args: Any, **kwargs: Any) -> Any:
            encontrado = super().get(*args, **kwargs)
            if not llamadas:
                llamadas.append("otra réplica")
                with sesiones() as otra, otra.begin():
                    otra.add(EventoRecibido(id=mensaje.id, tipo=TIPO, datos={}, procesado=True))
            return encontrado

    motor = sesiones.kw["bind"]
    con_carrera = sessionmaker(bind=motor, class_=SesionConCarrera, expire_on_commit=False)

    def manejador(_: Session, __: EventoRecibido) -> None:
        raise AssertionError("el manejador no debe correr: la otra réplica ya lo procesó")

    assert c.procesar(lambda: con_carrera(), mensaje, manejador) is False
    assert total_eventos(sesiones) == 1


def test_un_error_de_integridad_del_manejador_no_se_toma_por_duplicado(sesiones: sessionmaker[Session]) -> None:
    def manejador(_: Session, __: EventoRecibido) -> None:
        raise IntegrityError("INSERT", {}, Exception("otra restricción"))

    with pytest.raises(IntegrityError):
        c.procesar(lambda: sesiones(), c.Mensaje(uuid.uuid4(), TIPO, {}, 0), manejador)


# --- reintentos y cola de errores -----------------------------------------------------------


def test_exito_confirma_despues_de_guardar(sesiones: sessionmaker[Session]) -> None:
    canal = CanalFalso()
    antes = contador("procesado")
    estado: dict[str, int] = {}

    def manejador(sesion: Session, evento: EventoRecibido) -> None:
        sesion.flush()
        estado["al_manejar"] = len(canal.eventos)

    props = propiedades()
    consumidor_con(sesiones, manejador).atender(canal, entrega(etiqueta=11), props, CUERPO)
    assert estado["al_manejar"] == 0  # aún sin ack mientras se procesa
    assert canal.eventos == [("ack", 11)]
    assert total_eventos(sesiones) == 1
    assert contador("procesado") == antes + 1


def test_un_duplicado_se_confirma_sin_volver_a_procesar(sesiones: sessionmaker[Session]) -> None:
    llamadas = []
    consumidor = consumidor_con(sesiones, lambda s, e: llamadas.append(e.id))
    canal, props = CanalFalso(), propiedades()
    consumidor.atender(canal, entrega(etiqueta=1), props, CUERPO)
    antes = contador("duplicado")
    consumidor.atender(canal, entrega(etiqueta=2), props, CUERPO)
    assert len(llamadas) == 1
    assert canal.eventos == [("ack", 1), ("ack", 2)]
    assert contador("duplicado") == antes + 1


def fallar(_: Session, __: EventoRecibido) -> None:
    raise ConnectionError("detalle con el nombre de Ana Pérez")


@pytest.mark.parametrize("intentos_previos", [0, 1, 2])
def test_un_fallo_va_a_la_cola_de_espera_que_toca_y_luego_se_confirma(
    sesiones: sessionmaker[Session], intentos_previos: int
) -> None:
    canal, id_evento = CanalFalso(), uuid.uuid4()
    props = propiedades(id_evento, {c.CABECERA_INTENTOS: intentos_previos, c.CABECERA_TIPO: TIPO})
    antes = contador("reintento")
    consumidor_con(sesiones, fallar).atender(canal, entrega(c.COLA, 5), props, CUERPO)
    # Primero se publica (con confirmación del broker) y solo entonces se confirma el original
    assert [e[0] for e in canal.eventos] == ["publish", "ack"]
    publicado = canal.publicados()[0]
    assert publicado["cola"] == c.COLAS_REINTENTO[intentos_previos][0]
    assert publicado["cabeceras"][c.CABECERA_INTENTOS] == intentos_previos + 1
    assert publicado["cabeceras"][c.CABECERA_TIPO] == TIPO
    assert publicado["cuerpo"] == CUERPO
    assert publicado["message_id"] == str(id_evento)  # misma identidad: así funciona la idempotencia
    assert publicado["persistente"] is True
    assert contador("reintento") == antes + 1


def test_el_motivo_publicado_no_incluye_datos_personales(sesiones: sessionmaker[Session]) -> None:
    canal = CanalFalso()
    consumidor_con(sesiones, fallar).atender(canal, entrega(), propiedades(), CUERPO)
    motivo = canal.publicados()[0]["cabeceras"][c.CABECERA_ERROR]
    assert motivo == "ConnectionError"
    assert "Ana" not in motivo


def test_agotados_los_reintentos_va_a_la_cola_de_errores(sesiones: sessionmaker[Session]) -> None:
    canal = CanalFalso()
    props = propiedades(cabeceras={c.CABECERA_INTENTOS: len(c.COLAS_REINTENTO), c.CABECERA_TIPO: TIPO})
    antes = contador("error")
    consumidor_con(sesiones, fallar).atender(canal, entrega(c.COLA, 9), props, CUERPO)
    assert [e[0] for e in canal.eventos] == ["publish", "ack"]
    publicado = canal.publicados()[0]
    assert publicado["cola"] == c.COLA_ERRORES
    assert publicado["cabeceras"][c.CABECERA_ERROR] == "ConnectionError"
    assert publicado["cabeceras"][c.CABECERA_INTENTOS] == len(c.COLAS_REINTENTO) + 1
    assert contador("error") == antes + 1


def test_un_mensaje_mal_formado_no_se_reintenta_ni_llama_al_manejador(sesiones: sessionmaker[Session]) -> None:
    llamadas: list[Any] = []
    canal = CanalFalso()
    consumidor_con(sesiones, lambda s, e: llamadas.append(e)).atender(canal, entrega(), propiedades(), b"no es json")
    assert llamadas == []
    assert canal.publicados()[0]["cola"] == c.COLA_ERRORES
    assert canal.publicados()[0]["cuerpo"] == b"no es json"  # se conserva tal cual para revisarlo
    assert canal.eventos[-1] == ("ack", 7)
    assert total_eventos(sesiones) == 0


def test_si_la_base_no_responde_no_se_gastan_reintentos(sesiones: sessionmaker[Session]) -> None:
    def base_caida(_: Session, __: EventoRecibido) -> None:
        raise OperationalError("SELECT", {}, Exception("connection refused"))

    canal = CanalFalso()
    with pytest.raises(OperationalError):
        consumidor_con(sesiones, base_caida).atender(canal, entrega(), propiedades(), CUERPO)
    # Ni publicado ni confirmado: al cerrarse la conexión RabbitMQ lo devuelve a la cola
    assert canal.eventos == []


def test_dos_replicas_no_ejecutan_el_manejador_dos_veces_el_mismo_evento(sesiones: sessionmaker[Session]) -> None:
    """El INSERT se envía antes del manejador: así la segunda réplica choca ahí y no más tarde."""
    orden: list[str] = []
    mensaje = c.Mensaje(uuid.uuid4(), TIPO, {}, 0)

    def manejador(sesion: Session, _: EventoRecibido) -> None:
        # Con el flush hecho, la fila ya está en la transacción cuando corre el manejador
        orden.append("manejador")
        assert sesion.get(EventoRecibido, mensaje.id) is not None
        assert sesion.in_transaction()
        assert not sesion.new, "el INSERT debía haberse enviado antes del manejador"

    assert c.procesar(lambda: sesiones(), mensaje, manejador) is True
    assert orden == ["manejador"]


def test_un_error_inesperado_no_mata_el_hilo(sesiones: sessionmaker[Session], monkeypatch: pytest.MonkeyPatch) -> None:
    consumidor = consumidor_con(sesiones)
    llamadas = {"n": 0}

    def con_error() -> None:
        llamadas["n"] += 1
        raise ValueError("url inválida")

    def esperar(_: float) -> bool:
        if llamadas["n"] == 2:
            consumidor._detener.set()
        return consumidor._detener.is_set()

    monkeypatch.setattr(consumidor, "_consumir_una_conexion", con_error)
    monkeypatch.setattr(consumidor._detener, "wait", esperar)
    consumidor.ejecutar()
    assert llamadas["n"] == 2  # siguió intentando en vez de morir


def test_la_secuencia_completa_de_un_evento_que_nunca_funciona(sesiones: sessionmaker[Session]) -> None:
    """Un evento que siempre falla recorre las 3 esperas y termina en la cola de errores."""
    consumidor, id_evento = consumidor_con(sesiones, fallar), uuid.uuid4()
    cabeceras: dict[str, Any] = {c.CABECERA_TIPO: TIPO}
    destinos = []
    for _ in range(len(c.COLAS_REINTENTO) + 1):
        canal = CanalFalso()
        consumidor.atender(canal, entrega(c.COLA), propiedades(id_evento, cabeceras), CUERPO)
        publicado = canal.publicados()[0]
        destinos.append(publicado["cola"])
        cabeceras = publicado["cabeceras"]
    assert destinos == [nombre for nombre, _ in c.COLAS_REINTENTO] + [c.COLA_ERRORES]


# --- topología y ciclo de vida --------------------------------------------------------------


def test_la_topologia_declara_lo_que_el_flujo_necesita() -> None:
    topologia = c.definiciones_de_topologia()
    assert topologia["exchange"] == "aulaconecta.eventos"
    assert set(topologia["enlaces"]) == {"academico.promedio_bajo", "academico.falta_registrada", "academico.tarea_baja"}
    colas = topologia["colas"]
    # Lo que falla sin remedio va a la cola de errores por el exchange por defecto
    assert colas[c.COLA]["x-dead-letter-routing-key"] == c.COLA_ERRORES
    # Cada espera devuelve el mensaje a la cola principal al vencer su TTL
    for nombre, espera in c.COLAS_REINTENTO:
        assert colas[nombre]["x-message-ttl"] == espera
        assert colas[nombre]["x-dead-letter-routing-key"] == c.COLA
    assert "x-message-ttl" not in colas[c.COLA_ERRORES]  # los errores no caducan: alguien debe revisarlos


def test_las_esperas_crecen() -> None:
    esperas = [espera for _, espera in c.COLAS_REINTENTO]
    assert esperas == sorted(set(esperas))


def test_se_reconecta_con_espera_creciente_hasta_que_lo_detienen(
    sesiones: sessionmaker[Session], monkeypatch: pytest.MonkeyPatch
) -> None:
    consumidor = consumidor_con(sesiones)
    intentos = {"n": 0}
    esperas: list[float] = []

    def sin_broker() -> None:
        intentos["n"] += 1
        raise AMQPConnectionError("caído")

    def esperar(segundos: float) -> bool:
        esperas.append(segundos)
        if len(esperas) == 4:
            consumidor._detener.set()
        return consumidor._detener.is_set()

    monkeypatch.setattr(consumidor, "_consumir_una_conexion", sin_broker)
    monkeypatch.setattr(consumidor._detener, "wait", esperar)
    consumidor.ejecutar()
    assert esperas == [1, 2, 5, 10]
    assert intentos["n"] == 4


def test_el_servicio_no_abre_el_consumidor_sin_rabbitmq_url(monkeypatch: pytest.MonkeyPatch) -> None:
    from fastapi.testclient import TestClient

    from app import main

    creados: list[tuple[str, bool]] = []

    class Falso:
        def __init__(self, url: str, *_: Any) -> None:
            creados.append((url, False))

        def iniciar(self) -> None:
            creados[-1] = (creados[-1][0], True)

        def detener(self) -> None:
            creados.append(("detenido", True))

    monkeypatch.setattr(main, "Consumidor", Falso)
    monkeypatch.setenv("METRICAS_PUERTO", "-1")
    monkeypatch.setattr(main, "ejecutar_migraciones_al_arrancar", lambda: None)

    monkeypatch.delenv("RABBITMQ_URL", raising=False)
    with TestClient(main.crear_aplicacion()):
        pass
    assert creados == []

    monkeypatch.setenv("RABBITMQ_URL", "amqp://usuario@rabbit/%2F")
    with TestClient(main.crear_aplicacion()):
        assert creados == [("amqp://usuario@rabbit/%2F", True)]
    assert creados[-1] == ("detenido", True)
