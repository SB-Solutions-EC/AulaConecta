"""Configuración de WhatsApp Cloud API (T1221-A): apagada por defecto, completa o error sin filtrar secretos."""

import pytest

from app.whatsapp_config import (
    CUENTA_ID,
    NUMERO_ID,
    SECRETO_APP,
    TOKEN,
    TOKEN_VERIFICACION,
    VARIABLES_OBLIGATORIAS,
    VERSION_API,
    ConfiguracionWhatsAppInvalida,
    cargar_configuracion_whatsapp,
)

# Valores inventados con la forma de los reales; ninguno sirve contra Meta
COMPLETO = {
    TOKEN: "EAAprueba" + "x" * 40,
    NUMERO_ID: "109876543210987",
    CUENTA_ID: "208765432109876",
    SECRETO_APP: "abcd" * 8,
    TOKEN_VERIFICACION: "verificacion-" + "y" * 20,
}


def test_sin_variables_el_nivel_3_queda_apagado() -> None:
    assert cargar_configuracion_whatsapp({}) is None


def test_variables_vacias_cuentan_como_ausentes() -> None:
    # Docker Compose pasa ${VAR:-} como cadena vacía cuando el secreto no existe
    assert cargar_configuracion_whatsapp({nombre: "  " for nombre in VARIABLES_OBLIGATORIAS}) is None


def test_configuracion_completa_usa_la_version_por_defecto() -> None:
    configuracion = cargar_configuracion_whatsapp(COMPLETO)
    assert configuracion is not None
    assert configuracion.numero_id == COMPLETO[NUMERO_ID]
    assert configuracion.version_api == "v23.0"


def test_la_version_de_la_api_se_puede_cambiar() -> None:
    configuracion = cargar_configuracion_whatsapp({**COMPLETO, VERSION_API: "v27.0"})
    assert configuracion is not None
    assert configuracion.version_api == "v27.0"


def test_los_secretos_no_salen_en_repr_ni_en_el_resumen() -> None:
    configuracion = cargar_configuracion_whatsapp(COMPLETO)
    assert configuracion is not None
    texto = f"{configuracion!r} {configuracion} {configuracion.resumen()}"
    for secreto in (COMPLETO[TOKEN], COMPLETO[SECRETO_APP], COMPLETO[TOKEN_VERIFICACION]):
        assert secreto not in texto
    assert COMPLETO[NUMERO_ID] not in configuracion.resumen()
    assert configuracion.resumen().startswith("número …")


@pytest.mark.parametrize("falta", VARIABLES_OBLIGATORIAS)
def test_a_medias_falla_y_dice_cual_falta(falta: str) -> None:
    parcial = {nombre: valor for nombre, valor in COMPLETO.items() if nombre != falta}
    with pytest.raises(ConfiguracionWhatsAppInvalida) as error:
        cargar_configuracion_whatsapp(parcial)
    assert falta in str(error.value)
    assert not any(valor in str(error.value) for valor in parcial.values())


@pytest.mark.parametrize(
    ("variable", "valor"),
    [
        (NUMERO_ID, "no-es-un-numero"),
        (CUENTA_ID, "123"),
        (VERSION_API, "latest"),
        (TOKEN, "demasiado-corto"),
        (TOKEN, "con espacios " + "x" * 40),
        (SECRETO_APP, "corto"),
        (TOKEN_VERIFICACION, "con espacio dentro-----"),
    ],
)
def test_formato_invalido_falla_sin_mostrar_el_valor(variable: str, valor: str) -> None:
    with pytest.raises(ConfiguracionWhatsAppInvalida) as error:
        cargar_configuracion_whatsapp({**COMPLETO, variable: valor})
    assert variable in str(error.value)
    assert valor not in str(error.value)
