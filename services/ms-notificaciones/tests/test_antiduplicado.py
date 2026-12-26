"""Pruebas de clave de idempotencia y antiduplicados (T1229-C, RF-32, RF-34)."""

from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any
import uuid

from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.antiduplicado import (
    LONGITUD_MAXIMA_CLAVE,
    clave_antiduplicado_aviso,
    clave_idempotencia_diaria,
    normalizar_dia,
    normalizar_segmento,
)
from app.avisos import registrar_avisos
from app.db import Contacto, EventoRecibido, Notificacion

RUTA_INI = Path(__file__).resolve().parents[1] / "alembic.ini"
AHORA = datetime(2026, 12, 29, 9, 0, tzinfo=timezone.utc)
# Número ficticio armado por partes para cumplir las reglas de Gitleaks
NUMERO = "+593" + "9" + "12345678"


@pytest.fixture
def sesiones(tmp_path: Path) -> sessionmaker[Session]:
    """Base SQLite migrada con Alembic (0001 -> head) con las 3 plantillas oficiales."""
    motor = create_engine(f"sqlite:///{tmp_path / 'antiduplicado.db'}")
    config = Config(str(RUTA_INI))
    config.set_main_option("script_location", str(RUTA_INI.parent / "alembic"))
    with motor.begin() as conexion:
        config.attributes["connection"] = conexion
        command.upgrade(config, "head")
    return sessionmaker(bind=motor, expire_on_commit=False)


def _crear_contacto(sesiones: sessionmaker[Session], estudiante_id: uuid.UUID) -> uuid.UUID:
    cid = uuid.uuid4()
    with sesiones() as sesion, sesion.begin():
        sesion.add(
            Contacto(
                id=cid,
                representante_id=uuid.uuid4(),
                estudiante_id=estudiante_id,
                whatsapp=NUMERO,
                autoriza_avisos=True,
                fecha_autorizacion=AHORA - timedelta(days=30),
                fecha_baja=None,
            )
        )
    return cid


def _crear_evento(sesiones: sessionmaker[Session], tipo: str, datos: dict[str, Any]) -> uuid.UUID:
    eid = uuid.uuid4()
    with sesiones() as sesion, sesion.begin():
        sesion.add(EventoRecibido(id=eid, tipo=tipo, datos=datos))
    return eid


def test_normaliza_segmento_y_dia_en_distintos_formatos() -> None:
    assert normalizar_segmento("  Matemática  Básica ") == "matematica-basica"
    assert normalizar_segmento("Lengua_y_Literatura") == "lengua-y-literatura"

    assert normalizar_dia(date(2026, 12, 29)) == "2026-12-29"
    assert normalizar_dia(datetime(2026, 12, 29, 23, 30, tzinfo=timezone.utc)) == "2026-12-29"
    # 2026-12-29 22:00 en Ecuador (-05:00) equivale a 2026-12-30 03:00 UTC
    tz_ec = timezone(timedelta(hours=-5))
    assert normalizar_dia(datetime(2026, 12, 29, 22, 0, tzinfo=tz_ec)) == "2026-12-30"
    assert normalizar_dia("2026-12-29") == "2026-12-29"
    assert normalizar_dia("29/12/2026") == "2026-12-29"
    assert normalizar_dia("2026-12-29T15:00:00Z") == "2026-12-29"


@pytest.mark.parametrize("valor_invalido", ["", "   ", "---"])
def test_normalizar_segmento_rechaza_vacio(valor_invalido: str) -> None:
    with pytest.raises(ValueError):
        normalizar_segmento(valor_invalido)


@pytest.mark.parametrize("fecha_invalida", ["31/02/2026", "no-es-fecha", "2026-13-01", ""])
def test_normalizar_dia_rechaza_fechas_invalidas(fecha_invalida: str) -> None:
    with pytest.raises(ValueError):
        normalizar_dia(fecha_invalida)


def test_clave_es_determinista_y_distingue_las_cuatro_dimensiones() -> None:
    est1 = uuid.uuid4()
    est2 = uuid.uuid4()

    base = clave_idempotencia_diaria(est1, "Matemática", "FALTA_SIN_JUSTIFICAR", "29/12/2026")
    misma = clave_idempotencia_diaria(est1, "  matematica ", "falta sin justificar", "2026-12-29")
    assert base == misma

    assert clave_idempotencia_diaria(est2, "Matemática", "FALTA_SIN_JUSTIFICAR", "29/12/2026") != base
    assert clave_idempotencia_diaria(est1, "Lengua", "FALTA_SIN_JUSTIFICAR", "29/12/2026") != base
    assert clave_idempotencia_diaria(est1, "Matemática", "PROMEDIO_BAJO", "29/12/2026") != base
    assert clave_idempotencia_diaria(est1, "Matemática", "FALTA_SIN_JUSTIFICAR", "30/12/2026") != base


def test_clave_respeta_longitud_maxima_y_conserva_unicidad_con_hash() -> None:
    est = uuid.uuid4()
    contacto = uuid.uuid4()
    materia_a = "Asignatura experimental de ciencias aplicadas " * 8 + "Alfa"
    materia_b = "Asignatura experimental de ciencias aplicadas " * 8 + "Beta"

    clave_a = clave_idempotencia_diaria(
        est, materia_a, "FALTA_SIN_JUSTIFICAR", "2026-12-29", contacto_id=contacto, canal="WHATSAPP_ASISTIDO"
    )
    clave_b = clave_idempotencia_diaria(
        est, materia_b, "FALTA_SIN_JUSTIFICAR", "2026-12-29", contacto_id=contacto, canal="WHATSAPP_ASISTIDO"
    )

    assert len(clave_a) <= LONGITUD_MAXIMA_CLAVE
    assert len(clave_b) <= LONGITUD_MAXIMA_CLAVE
    assert clave_a != clave_b


def test_clave_antiduplicado_aviso_usa_dia_o_periodo() -> None:
    est = uuid.uuid4()
    contacto = uuid.uuid4()

    con_dia = clave_antiduplicado_aviso(
        contacto, "WHATSAPP_ASISTIDO", "FALTA_SIN_JUSTIFICAR", estudiante_id=est, materia="Matemática", periodo="2026-T1", dia="29/12/2026"
    )
    con_periodo = clave_antiduplicado_aviso(
        contacto, "WHATSAPP_ASISTIDO", "PROMEDIO_BAJO", estudiante_id=est, materia="Matemática", periodo="2026-T1"
    )
    assert con_dia.endswith("2026-12-29")
    assert con_periodo.endswith("2026-t1")


def test_registrar_avisos_evita_duplicados_por_estudiante_materia_motivo_y_dia(
    sesiones: sessionmaker[Session],
) -> None:
    estudiante = uuid.uuid4()
    _crear_contacto(sesiones, estudiante)

    def publicar_y_registrar(tipo: str, materia: str, fecha: str | None = None, periodo: str = "2026-T1") -> int:
        datos: dict[str, Any] = {
            "estudianteId": str(estudiante),
            "periodo": periodo,
            "representante": "Rosa Prueba",
            "estudiante": "Camila Ficticia",
            "materia": materia,
        }
        if fecha is not None:
            datos["fecha"] = fecha
        eid = _crear_evento(sesiones, tipo, datos)
        with sesiones() as sesion, sesion.begin():
            return registrar_avisos(sesion, sesion.get(EventoRecibido, eid), ("WHATSAPP_ASISTIDO",))

    # Mismo estudiante, misma materia (con/sin tilde) y mismo día (DD/MM/YYYY vs YYYY-MM-DD) -> 1 solo aviso
    assert publicar_y_registrar("academico.falta_registrada", "Matemática", "29/12/2026") == 1
    assert publicar_y_registrar("academico.falta_registrada", " matematica ", "2026-12-29") == 0

    # Día siguiente -> 2.º aviso permitido
    assert publicar_y_registrar("academico.falta_registrada", "Matemática", "30/12/2026") == 1

    # Distinta materia mismo día -> 3.º aviso permitido
    assert publicar_y_registrar("academico.falta_registrada", "Lengua", "29/12/2026") == 1

    # Distinto motivo misma materia mismo periodo -> 4.º aviso permitido
    assert publicar_y_registrar("academico.promedio_bajo", "Matemática") == 1
    # Duplicado de promedio bajo misma materia mismo periodo -> bloqueado
    assert publicar_y_registrar("academico.promedio_bajo", "matematica") == 0
    # Promedio bajo en otra materia mismo periodo -> 5.º aviso permitido
    assert publicar_y_registrar("academico.promedio_bajo", "Lengua") == 1

    with sesiones() as sesion:
        avisos = list(sesion.scalars(select(Notificacion)))
    assert len(avisos) == 5
    assert len({a.clave_antiduplicado for a in avisos}) == 5
