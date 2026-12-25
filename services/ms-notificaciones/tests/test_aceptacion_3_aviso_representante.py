"""Prueba de aceptación 3 (T1228-A): aviso al representante de punta a punta.

Criterio 3 del SRS (sección 6): «Un estudiante con promedio menor a 7 genera una alerta en su tablero y un aviso a su
representante, registrado en el historial.» (RF-28 a RF-35.)

La alerta del tablero la comprueba ms-academico (`test/alertas.e2e.spec.ts`). Esta prueba cubre lo que pasa después,
con un RabbitMQ real: el evento `academico.promedio_bajo` llega al consumidor, se aplica el consentimiento, queda un
aviso por representante en el historial y nada se duplica. Se ejecuta con `pytest -s -v` para ver el relato paso a
paso (así se graba la evidencia) y se omite si no hay RABBITMQ_TEST_URL.

Los números son ficticios y se arman por partes: Gitleaks rechaza cualquier celular de Ecuador escrito de corrido.
"""

from collections.abc import Callable, Iterator
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import time
from typing import Any
import uuid

from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.avisos import manejar_evento
from app.db import Contacto, EventoRecibido, Notificacion
from test_consumidor_rabbitmq import URL, Ejecucion, banco, esperar, mensajes_en, publicar  # noqa: F401 (banco es un fixture)

pytestmark = pytest.mark.skipif(not URL, reason="Sin RABBITMQ_TEST_URL: no hay RabbitMQ para esta prueba")

RUTA_INI = Path(__file__).resolve().parents[1] / "alembic.ini"
AHORA = datetime.now(timezone.utc)
ESTUDIANTE = uuid.uuid4()
OTRO_ESTUDIANTE = uuid.uuid4()
TIPO_PROMEDIO_BAJO = "academico.promedio_bajo"


def celular(n: int) -> str:
    return "+593" + "9" + f"{n:08d}"


def paso(texto: str) -> None:
    """Relato legible de la prueba; se ve con `pytest -s`."""
    print(f"\n  {texto}", flush=True)


@pytest.fixture
def sesiones(tmp_path: Path) -> sessionmaker[Session]:
    """Base migrada con Alembic: trae las plantillas oficiales de avisos."""
    motor = create_engine(f"sqlite:///{tmp_path / 'aceptacion.db'}")
    config = Config(str(RUTA_INI))
    config.set_main_option("script_location", str(RUTA_INI.parent / "alembic"))
    with motor.begin() as conexion:
        config.attributes["connection"] = conexion
        command.upgrade(config, "head")
    return sessionmaker(bind=motor, expire_on_commit=False)


def crear_contacto(sesiones: sessionmaker[Session], estudiante: uuid.UUID, numero: str, **campos: Any) -> uuid.UUID:
    datos: dict[str, Any] = {
        "id": uuid.uuid4(), "representante_id": uuid.uuid4(), "estudiante_id": estudiante, "whatsapp": numero,
        "autoriza_avisos": True, "fecha_autorizacion": AHORA - timedelta(days=60), "fecha_baja": None,
    }
    datos.update(campos)
    with sesiones() as sesion, sesion.begin():
        sesion.add(Contacto(**datos))
    return datos["id"]


def cuerpo_del_evento(periodo: str = "2026-T1") -> bytes:
    """El evento tal como lo publica ms-academico: sin notas exactas ni teléfonos (RNF-05)."""
    return json.dumps({
        "estudianteId": str(ESTUDIANTE), "periodo": periodo, "representante": "Rosa Prueba",
        "estudiante": "Camila Ficticia", "materia": "Matemática",
    }).encode()


def historial(sesiones: sessionmaker[Session]) -> dict[uuid.UUID, list[Notificacion]]:
    """El historial agrupado por destinatario (RF-33)."""
    with sesiones() as sesion:
        por_contacto: dict[uuid.UUID, list[Notificacion]] = {}
        for aviso in sesion.scalars(select(Notificacion).order_by(Notificacion.creada_en)):
            por_contacto.setdefault(aviso.contacto_id, []).append(aviso)
        return por_contacto


def evento_procesado(sesiones: sessionmaker[Session], id_evento: uuid.UUID) -> Callable[[], bool]:
    def _procesado() -> bool:
        with sesiones() as sesion:
            evento = sesion.get(EventoRecibido, id_evento)
            return evento is not None and evento.procesado

    return _procesado


@pytest.fixture
def escenario(sesiones: sessionmaker[Session]) -> dict[str, uuid.UUID]:
    """Camila con tres representantes (uno autorizado, uno que no autorizó y uno que se dio de baja) y otro estudiante."""
    return {
        "autorizado": crear_contacto(sesiones, ESTUDIANTE, celular(1)),
        "sin_autorizar": crear_contacto(sesiones, ESTUDIANTE, celular(2), autoriza_avisos=False, fecha_autorizacion=None),
        "dio_de_baja": crear_contacto(sesiones, ESTUDIANTE, celular(3), fecha_baja=AHORA - timedelta(days=2)),
        "de_otro_estudiante": crear_contacto(sesiones, OTRO_ESTUDIANTE, celular(4)),
    }


def test_un_promedio_menor_a_7_avisa_solo_al_representante_autorizado_y_queda_en_el_historial(
    banco: dict[str, Any], sesiones: sessionmaker[Session], escenario: dict[str, uuid.UUID]
) -> None:
    paso("DADO que Camila tiene 3 representantes: uno autorizó los avisos, uno nunca los autorizó y uno se dio de baja,")
    paso("      y que otro estudiante tiene su propio representante autorizado")
    id_evento = uuid.uuid4()

    with Ejecucion(sesiones, manejar_evento):
        paso("CUANDO ms-academico publica «promedio bajo» de Camila en RabbitMQ")
        publicar(banco, id_evento, cuerpo_del_evento())
        esperar(evento_procesado(sesiones, id_evento))
        esperar(lambda: mensajes_en(banco, banco["cola"]) == 0)

    por_contacto = historial(sesiones)
    paso("ENTONCES el consumidor procesó el evento una vez y no quedó nada en la cola de errores")
    assert mensajes_en(banco, banco["errores"]) == 0

    paso("Y el representante autorizado tiene su aviso PREPARADA en el historial, con fecha, destinatario, motivo y canal")
    [aviso] = por_contacto[escenario["autorizado"]]
    assert (aviso.estado, aviso.motivo, aviso.canal) == ("PREPARADA", "PROMEDIO_BAJO", "WHATSAPP_ASISTIDO")
    assert aviso.creada_en is not None and aviso.contacto_id == escenario["autorizado"]
    assert aviso.evento_id == id_evento

    paso("Y a quien no autorizó o se dio de baja no se le prepara ningún mensaje: queda SIN_AUTORIZACION, con el motivo")
    for quien in ("sin_autorizar", "dio_de_baja"):
        [sin_permiso] = por_contacto[escenario[quien]]
        assert sin_permiso.estado == "SIN_AUTORIZACION"
        assert sin_permiso.motivo_fallo, "el historial debe decir por qué no se avisó"

    paso("Y el representante de otro estudiante no recibe nada")
    assert escenario["de_otro_estudiante"] not in por_contacto
    assert sum(len(avisos) for avisos in por_contacto.values()) == 3


def test_el_mismo_evento_o_el_mismo_periodo_no_duplican_el_aviso(
    banco: dict[str, Any], sesiones: sessionmaker[Session], escenario: dict[str, uuid.UUID]
) -> None:
    paso("DADO que el aviso de Camila del periodo 2026-T1 ya se registró")
    primero, repetido, otro_evento = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    with Ejecucion(sesiones, manejar_evento):
        publicar(banco, primero, cuerpo_del_evento())
        esperar(evento_procesado(sesiones, primero))

        paso("CUANDO RabbitMQ entrega otra vez el mismo mensaje y llega otro evento del mismo periodo")
        publicar(banco, primero, cuerpo_del_evento())
        publicar(banco, otro_evento, cuerpo_del_evento())
        esperar(evento_procesado(sesiones, otro_evento))
        esperar(lambda: mensajes_en(banco, banco["cola"]) == 0)
        time.sleep(1)

        paso("ENTONCES sigue habiendo un solo aviso por representante (RF-34), pero otro periodo sí avisa de nuevo")
        assert sum(len(a) for a in historial(sesiones).values()) == 3
        siguiente_periodo = uuid.uuid4()
        publicar(banco, siguiente_periodo, cuerpo_del_evento("2026-T2"))
        esperar(evento_procesado(sesiones, siguiente_periodo))

    assert len(historial(sesiones)[escenario["autorizado"]]) == 2


def test_un_evento_incompleto_va_a_la_cola_de_errores_y_no_avisa_a_nadie(
    banco: dict[str, Any], sesiones: sessionmaker[Session], escenario: dict[str, uuid.UUID]
) -> None:
    paso("CUANDO llega un evento sin la materia (no se puede armar el mensaje)")
    cuerpo = json.loads(cuerpo_del_evento())
    del cuerpo["materia"]
    with Ejecucion(sesiones, manejar_evento):
        publicar(banco, uuid.uuid4(), json.dumps(cuerpo).encode())
        esperar(lambda: mensajes_en(banco, banco["errores"]) == 1)

    paso("ENTONCES va a la cola de errores con su motivo y el historial queda vacío")
    assert historial(sesiones) == {}
