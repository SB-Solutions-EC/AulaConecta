"""WhatsApp Cloud API al arrancar el servicio (T1221-A): apagado por defecto y sin arrancar si quedó a medias."""

import pytest
from fastapi.testclient import TestClient

from app.main import crear_aplicacion
from app.whatsapp_config import ConfiguracionWhatsAppInvalida
from tests.test_whatsapp_config import COMPLETO


@pytest.fixture(autouse=True)
def entorno_limpio(monkeypatch: pytest.MonkeyPatch) -> None:
    for nombre in COMPLETO:
        monkeypatch.delenv(nombre, raising=False)
    monkeypatch.setenv("METRICAS_PUERTO", "-1")


def test_sin_secretos_arranca_con_whatsapp_apagado() -> None:
    with TestClient(crear_aplicacion()) as cliente:
        assert cliente.app.state.whatsapp is None
        assert cliente.get("/health").json() == {"status": "UP"}


def test_con_los_secretos_completos_arranca_con_la_configuracion(monkeypatch: pytest.MonkeyPatch) -> None:
    for nombre, valor in COMPLETO.items():
        monkeypatch.setenv(nombre, valor)
    with TestClient(crear_aplicacion()) as cliente:
        assert cliente.app.state.whatsapp.numero_id == COMPLETO["WHATSAPP_PHONE_NUMBER_ID"]


def test_a_medias_no_arranca(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", COMPLETO["WHATSAPP_ACCESS_TOKEN"])
    with pytest.raises(ConfiguracionWhatsAppInvalida), TestClient(crear_aplicacion()):
        pass
