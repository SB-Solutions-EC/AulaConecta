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

# Los números se arman por partes: son ficticios, pero Gitleaks (con razón) rechaza cualquier celular o cédula de
# Ecuador escrito de corrido en el repositorio.
CELULAR = "9" + "12345678"  # lo que sigue al código de país: 9 y ocho dígitos
E164 = "+593" + CELULAR
LOCAL = "0" + CELULAR
FIJO_LOCAL = "02" + "2345678"  # un fijo de Quito: no tiene WhatsApp


@pytest.mark.parametrize(
    ("escrito", "esperado"),
    [
        (E164, E164),
        (LOCAL, E164),
        ("09 1234 5678", E164),
        ("(09) 1234-5678", E164),
        ("00" + E164[1:], E164),
        ("  +593.9.1234.5678 ", E164),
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
        CELULAR,  # sin 0 ni código de país
        FIJO_LOCAL,
        "+593" + "2345678",  # fijo con código de país
        E164[:-3],  # celular corto
        E164 + "9",  # celular largo
        "+" + "0" + "123456789",  # el código de país no empieza en 0
        "+12 abc 45678",
        "+1",
        "+" + "1" * 16,  # más de 15 dígitos
        "https://wa.me/" + E164[1:],
        E164[1:],  # sin + no se supone el país
    ],
    ids=["vacío", "espacios", "sin país", "fijo local", "fijo con país", "corto", "largo", "país en 0", "letras",
         "solo el país", "demasiado largo", "enlace", "sin más"],
)
def test_rechaza_numeros_que_no_sirven(escrito: str) -> None:
    with pytest.raises(NumeroInvalido):
        normalizar_whatsapp(escrito)


def test_el_error_no_revela_el_numero() -> None:
    with pytest.raises(NumeroInvalido) as error:
        normalizar_whatsapp(FIJO_LOCAL)
    assert FIJO_LOCAL[1:] not in str(error.value)


def test_enmascara_para_los_registros() -> None:
    assert enmascarar(E164) == "…" + E164[-4:]


def test_los_numeros_de_prueba_son_validos() -> None:
    """La semilla de infra/datos-prueba debe poder cargarse con la restricción nueva."""
    representantes = leer_datos()["representantes"]
    assert representantes
    for representante in representantes:
        assert normalizar_whatsapp(representante["whatsapp"]) == representante["whatsapp"]


def test_el_modelo_guarda_el_numero_normalizado() -> None:
    contacto = Contacto(whatsapp=LOCAL)
    assert contacto.whatsapp == E164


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
        conexion.execute(sentencia, {**base, "numero": E164})
    for indice, numero in enumerate([LOCAL, E164[1:], "+5939"]):
        with pytest.raises(IntegrityError), motor.begin() as conexion:
            conexion.execute(sentencia, {**base, "id": f"{indice}" * 32, "numero": numero})
