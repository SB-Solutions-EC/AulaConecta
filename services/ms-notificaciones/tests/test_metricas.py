"""Métricas de Prometheus de ms-notificaciones (T1202-A): solo en su puerto interno."""

import urllib.error
import urllib.request
import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app, crear_aplicacion
from app.metricas import REGISTRO, iniciar_servidor_metricas, puerto_metricas
from prometheus_client import generate_latest

cliente = TestClient(app)


def metricas() -> str:
    return generate_latest(REGISTRO).decode()


def test_cada_peticion_queda_medida_con_su_ruta_y_su_estado() -> None:
    cliente.get("/health")
    texto = metricas()
    assert 'http_server_request_duration_seconds_count{estado="200",metodo="GET",ruta="/health"}' in texto
    assert "process_cpu_seconds_total" in texto or "python_info" in texto


def test_la_url_real_no_llega_a_las_etiquetas() -> None:
    identificador = str(uuid.uuid4())
    cliente.get(f"/no-existe/{identificador}?cedula=9912345678")
    texto = metricas()
    assert identificador not in texto
    assert "9912345678" not in texto
    assert 'ruta="sin_ruta"' in texto


@pytest.mark.parametrize("ruta", ["/metrics", "/prometheus", "/actuator/prometheus"])
def test_no_hay_metricas_en_el_puerto_del_servicio(ruta: str) -> None:
    respuesta = cliente.get(ruta)
    assert respuesta.status_code == 404
    assert "http_server_request_duration_seconds" not in respuesta.text


def test_el_servidor_de_metricas_responde_en_su_puerto() -> None:
    servidor, hilo = iniciar_servidor_metricas(0)
    try:
        puerto = servidor.server_address[1]
        with urllib.request.urlopen(f"http://127.0.0.1:{puerto}/metrics", timeout=5) as respuesta:
            assert respuesta.status == 200
            assert respuesta.headers["Content-Type"].startswith("text/plain")
            assert "http_server_request_duration_seconds" in respuesta.read().decode()
    finally:
        servidor.shutdown()
        hilo.join(timeout=5)


def test_al_arrancar_abre_y_al_cerrar_cierra_el_puerto_de_metricas(monkeypatch: pytest.MonkeyPatch) -> None:
    # Con TestClient como contexto se ejecuta el ciclo de vida, igual que con uvicorn
    import socket

    with socket.socket() as libre:
        libre.bind(("127.0.0.1", 0))
        puerto = libre.getsockname()[1]
    monkeypatch.setenv("METRICAS_PUERTO", str(puerto))
    with TestClient(crear_aplicacion()):
        with urllib.request.urlopen(f"http://127.0.0.1:{puerto}/metrics", timeout=5) as respuesta:
            assert respuesta.status == 200
    with pytest.raises(urllib.error.URLError):
        urllib.request.urlopen(f"http://127.0.0.1:{puerto}/metrics", timeout=2)


def test_metricas_apagadas_con_menos_uno(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("METRICAS_PUERTO", "-1")
    assert puerto_metricas() == -1
    with TestClient(crear_aplicacion()) as local:
        assert local.get("/health").status_code == 200


@pytest.mark.parametrize("valor", ["abc", "-2", "70000"])
def test_rechaza_un_puerto_invalido(monkeypatch: pytest.MonkeyPatch, valor: str) -> None:
    monkeypatch.setenv("METRICAS_PUERTO", valor)
    with pytest.raises(ValueError, match="METRICAS_PUERTO"):
        puerto_metricas()
