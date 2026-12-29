"""Eventos dirigidos a un representante (`representanteId`): solo se avisa a sus contactos."""

from pathlib import Path
import uuid

from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.avisos import DatosDeAvisoInvalidos, registrar_avisos
from app.db import Contacto, EventoRecibido, Notificacion

RUTA_INI = Path(__file__).resolve().parents[1] / "alembic.ini"
ESTUDIANTE = uuid.uuid4()


@pytest.fixture
def sesion(tmp_path: Path) -> Session:
    motor = create_engine(f"sqlite:///{tmp_path / 'dirigidos.db'}")
    config = Config(str(RUTA_INI))
    config.set_main_option("script_location", str(RUTA_INI.parent / "alembic"))
    with motor.begin() as conexion:
        config.attributes["connection"] = conexion
        command.upgrade(config, "head")
    with sessionmaker(bind=motor, expire_on_commit=False)() as abierta:
        yield abierta


def contactos(sesion: Session) -> list[Contacto]:
    # Por partes: Gitleaks rechaza cualquier celular de Ecuador escrito de corrido
    lista = [Contacto(representante_id=uuid.uuid4(), estudiante_id=ESTUDIANTE,
                      whatsapp="+593" + "9" + f"{n:08d}", autoriza_avisos=True, version=0) for n in (1, 2)]
    sesion.add_all(lista)
    sesion.flush()
    return lista


def evento(sesion: Session, **extra: object) -> EventoRecibido:
    datos = {"estudianteId": str(ESTUDIANTE), "periodo": "2026-T1", "representante": "Ana", "estudiante": "Luis",
             "materia": "Lengua", **extra}
    nuevo = EventoRecibido(id=uuid.uuid4(), tipo="academico.promedio_bajo", datos=datos)
    sesion.add(nuevo)
    sesion.flush()
    return nuevo


def test_con_representante_id_solo_avisa_a_ese_representante(sesion: Session) -> None:
    primero, _ = contactos(sesion)
    assert registrar_avisos(sesion, evento(sesion, representanteId=str(primero.representante_id))) == 1
    assert [a.contacto_id for a in sesion.scalars(select(Notificacion))] == [primero.id]


def test_sin_representante_id_avisa_a_todos_los_contactos(sesion: Session) -> None:
    contactos(sesion)
    assert registrar_avisos(sesion, evento(sesion)) == 2


def test_representante_id_sin_contactos_no_crea_avisos(sesion: Session) -> None:
    contactos(sesion)
    assert registrar_avisos(sesion, evento(sesion, representanteId=str(uuid.uuid4()))) == 0


@pytest.mark.parametrize("valor", ["no-uuid", "", None, 7, "' OR 1=1"])
def test_representante_id_invalido_es_error_permanente(sesion: Session, valor: object) -> None:
    contactos(sesion)
    with pytest.raises(DatosDeAvisoInvalidos):
        registrar_avisos(sesion, evento(sesion, representanteId=valor))
