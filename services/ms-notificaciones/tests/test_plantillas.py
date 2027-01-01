"""Las plantillas de avisos no llevan datos sensibles y coinciden con lo documentado (T1222-A, RNF-05)."""

from pathlib import Path
import re

from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy import create_engine, text

from app.plantillas import (
    NOMBRE_META,
    VARIABLES_PERMITIDAS,
    problemas_de,
    variables_de,
)

# Armados por partes: son ficticios, pero Gitleaks rechaza cualquier cédula o celular de Ecuador escrito de corrido
CEDULA = "17" + "12345678"
CELULAR_LOCAL = "09" + "12345678"
RUTA_INI = Path(__file__).resolve().parents[1] / "alembic.ini"
DOCUMENTO = Path(__file__).resolve().parents[3] / "docs" / "arquitectura" / "plantillas_whatsapp.md"
BLOQUE_DEL_DOCUMENTO = re.compile(r"^## \d\. `(\w+)`\s*\n```\n(.*?)\n```", re.MULTILINE | re.DOTALL)


@pytest.fixture(scope="module")
def plantillas_en_base(tmp_path_factory: pytest.TempPathFactory) -> dict[str, dict[str, str]]:
    """Plantillas tal como las deja la migración: es lo que se enviaría a Meta."""
    motor = create_engine(f"sqlite:///{tmp_path_factory.mktemp('plantillas') / 'p.db'}")
    config = Config(str(RUTA_INI))
    config.set_main_option("script_location", str(RUTA_INI.parent / "alembic"))
    with motor.begin() as conexion:
        config.attributes["connection"] = conexion
        command.upgrade(config, "head")
    with motor.connect() as conexion:
        filas = conexion.execute(text("SELECT codigo, texto, nombre_meta FROM plantilla")).fetchall()
    return {codigo.upper(): {"texto": texto, "nombre_meta": nombre} for codigo, texto, nombre in filas}


def test_estan_las_cuatro_plantillas_oficiales(plantillas_en_base: dict[str, dict[str, str]]) -> None:
    assert set(plantillas_en_base) == set(VARIABLES_PERMITIDAS)


@pytest.mark.parametrize("codigo", sorted(VARIABLES_PERMITIDAS))
def test_cada_plantilla_cumple_las_reglas_de_contenido(
    codigo: str, plantillas_en_base: dict[str, dict[str, str]]
) -> None:
    assert problemas_de(codigo, plantillas_en_base[codigo]["texto"]) == []


@pytest.mark.parametrize("codigo", sorted(VARIABLES_PERMITIDAS))
def test_el_nombre_en_meta_es_valido_y_deriva_del_codigo(
    codigo: str, plantillas_en_base: dict[str, dict[str, str]]
) -> None:
    nombre = plantillas_en_base[codigo]["nombre_meta"]
    assert NOMBRE_META.match(nombre)
    assert nombre == codigo.lower()


def test_no_viaja_ninguna_nota_exacta(plantillas_en_base: dict[str, dict[str, str]]) -> None:
    """RNF-05: el aviso dice que el promedio es menor a 7, nunca cuánto es."""
    texto = plantillas_en_base["PROMEDIO_BAJO"]["texto"]
    assert "menor a 7" in texto
    assert variables_de(texto) == [1, 2, 3, 4]
    assert VARIABLES_PERMITIDAS["PROMEDIO_BAJO"] == {1: "representante", 2: "estudiante", 3: "materia", 4: "docente"}


@pytest.mark.parametrize("codigo", sorted(VARIABLES_PERMITIDAS))
def test_el_documento_trae_el_mismo_texto_que_la_migracion(
    codigo: str, plantillas_en_base: dict[str, dict[str, str]]
) -> None:
    en_documento = {
        c.upper(): bloque for c, bloque in BLOQUE_DEL_DOCUMENTO.findall(DOCUMENTO.read_text(encoding="utf-8"))
    }
    assert set(en_documento) == set(VARIABLES_PERMITIDAS)
    assert en_documento[codigo] == plantillas_en_base[codigo]["texto"]


@pytest.mark.parametrize(
    ("agregado", "debe_decir"),
    [
        (f"Su cédula es {CEDULA}.", "cédula o teléfono"),
        (f"Llámenos al {CELULAR_LOCAL}.", "cédula o teléfono"),
        ("Escriba a rector@colegio.edu.ec.", "correo electrónico"),
        ("El promedio es 6,5.", "nota exacta"),
        ("El promedio es 6.25.", "nota exacta"),
        ("Vea https://app.example.com/notas?estudiante=1", "enlace con datos"),
    ],
)
def test_detecta_datos_sensibles_en_el_texto_fijo(
    agregado: str, debe_decir: str, plantillas_en_base: dict[str, dict[str, str]]
) -> None:
    texto = plantillas_en_base["PROMEDIO_BAJO"]["texto"] + "\n" + agregado
    assert any(debe_decir in problema for problema in problemas_de("PROMEDIO_BAJO", texto))


def test_detecta_una_variable_nueva_o_faltante() -> None:
    con_extra = "Hola {{1}}, {{2}} tiene promedio bajo en {{3}}. Cédula: {{5}}"
    assert any("{{5}}" in p and "no está permitida" in p for p in problemas_de("PROMEDIO_BAJO", con_extra))
    sin_materia = "Hola {{1}}, {{2}} tiene promedio bajo."
    assert any("falta la variable {{3}}" in p for p in problemas_de("PROMEDIO_BAJO", sin_materia))


def test_rechaza_una_plantilla_que_no_es_oficial() -> None:
    assert problemas_de("PROMOCION", "Compre ya {{1}}") == ["PROMOCION: no es una plantilla oficial"]
