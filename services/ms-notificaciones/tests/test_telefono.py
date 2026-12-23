"""Validación del número de WhatsApp (T1222-A, RF-29, RNF-05)."""

from pathlib import Path

from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError

from app.db import Contacto
from app.semilla import leer_datos
from app.telefono import NumeroInvalido, enmascarar, normalizar_whatsapp

RUTA_INI = Path(__file__).resolve().parents[1] / "alembic.ini"


@pytest.mark.parametrize(
    ("escrito", "esperado"),
    [
        ("+593991234567", "+593991234567"),
        ("0991234567", "+593991234567"),
        ("099 123 4567", "+593991234567"),
        ("(099) 123-4567", "+593991234567"),
        ("00593991234567", "+593991234567"),
        ("  +593.99.123.4567 ", "+593991234567"),
        # Otros países se aceptan solo con su código; no se adivina nada
        ("+12025550101", "+12025550101"),
        ("0034612345678", "+34612345678"),
    ],
)
def test_normaliza_a_e164(escrito: str, esperado: str) -> None:
    assert normalizar_whatsapp(escrito) == esperado


@pytest.mark.parametrize(
    "escrito",
    [
        "",
        "   ",
        "991234567",  # sin 0 ni código de país
        "0212345678",  # fijo de Quito: no tiene WhatsApp
        "+59322345678",  # fijo con código de país
        "+5939912345",  # celular corto
        "+59399123456789",  # celular largo
        "+0123456789",  # el código de país no empieza en 0
        "+12 abc 45678",
        "+1",
        "+1234567890123456",  # más de 15 dígitos
        "https://wa.me/593991234567",
        "593991234567",  # sin + no se supone el país
    ],
)
def test_rechaza_numeros_que_no_sirven(escrito: str) -> None:
    with pytest.raises(NumeroInvalido):
        normalizar_whatsapp(escrito)


def test_el_error_no_revela_el_numero() -> None:
    with pytest.raises(NumeroInvalido) as error:
        normalizar_whatsapp("0212345678")
    assert "212345678" not in str(error.value)


def test_enmascara_para_los_registros() -> None:
    assert enmascarar("+593991234567") == "…4567"


def test_los_numeros_de_prueba_son_validos() -> None:
    """La semilla de infra/datos-prueba debe poder cargarse con la restricción nueva."""
    representantes = leer_datos()["representantes"]
    assert representantes
    for representante in representantes:
        assert normalizar_whatsapp(representante["whatsapp"]) == representante["whatsapp"]


def test_el_modelo_guarda_el_numero_normalizado() -> None:
    contacto = Contacto(whatsapp="099 123 4567")
    assert contacto.whatsapp == "+593991234567"


def test_el_modelo_rechaza_un_numero_invalido() -> None:
    with pytest.raises(NumeroInvalido):
        Contacto(whatsapp="12345")


def test_la_base_rechaza_un_numero_sin_codigo_de_pais(tmp_path: Path) -> None:
    """Última barrera: aunque alguien escriba SQL a mano, el número lleva código de país."""
    motor = create_engine(f"sqlite:///{tmp_path / 'contacto.db'}")
    config = Config(str(RUTA_INI))
    config.set_main_option("script_location", str(RUTA_INI.parent / "alembic"))
    with motor.begin() as conexion:
        config.attributes["connection"] = conexion
        command.upgrade(config, "head")

    sentencia = text(
        "INSERT INTO contacto (id, representante_id, estudiante_id, whatsapp, autoriza_avisos, version) "
        "VALUES (:id, :r, :e, :numero, 0, 0)"
    )
    base = {"id": "a" * 32, "r": "b" * 32, "e": "c" * 32}
    with motor.begin() as conexion:
        conexion.execute(sentencia, {**base, "numero": "+593991234567"})
    for indice, numero in enumerate(["0991234567", "593991234567", "+5939"]):
        with pytest.raises(IntegrityError), motor.begin() as conexion:
            conexion.execute(sentencia, {**base, "id": f"{indice}" * 32, "numero": numero})
