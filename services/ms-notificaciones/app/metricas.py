"""Métricas de Prometheus de ms-notificaciones (T1202-A, RNF-06).

Se sirven en un puerto interno aparte (METRICAS_PUERTO, por defecto 9464) y nunca en el puerto 8000, que el
gateway publica en /api/notificaciones/*: así solo Prometheus, desde la red interna, puede leerlas.
"""

import os
import time
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from prometheus_client import (
    CollectorRegistry,
    Counter,
    GCCollector,
    Gauge,
    Histogram,
    PlatformCollector,
    ProcessCollector,
    start_http_server,
)

REGISTRO = CollectorRegistry()
# Memoria, CPU, descriptores abiertos y recolector de basura del proceso
ProcessCollector(registry=REGISTRO)
PlatformCollector(registry=REGISTRO)
GCCollector(registry=REGISTRO)

EVENTOS_CONSUMIDOS = Counter(
    "notificaciones_eventos_consumidos_total",
    "Eventos de RabbitMQ por resultado: procesado, duplicado, reintento o error",
    ["resultado"],
    registry=REGISTRO,
)

CONSUMIDOR_CONECTADO = Gauge(
    "notificaciones_consumidor_conectado",
    "1 si el consumidor de RabbitMQ está conectado y consumiendo; 0 si no (alertar si se queda en 0)",
    registry=REGISTRO,
)

DURACION_PETICIONES = Histogram(
    "http_server_request_duration_seconds",
    "Duración de las peticiones HTTP de ms-notificaciones",
    ["metodo", "ruta", "estado"],
    buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5),
    registry=REGISTRO,
)


def ruta_de(peticion: Request) -> str:
    """El patrón de la ruta (/plantillas/{id}), nunca la URL real: ni ids ni datos en las etiquetas."""
    ruta = peticion.scope.get("route")
    patron = getattr(ruta, "path", None)
    return patron if isinstance(patron, str) else "sin_ruta"


def registrar_metricas(aplicacion: FastAPI) -> None:
    """Mide cada petición al terminar, con su método, su ruta y su estado."""

    @aplicacion.middleware("http")
    async def _medir(peticion: Request, siguiente: Callable[[Request], Awaitable[Response]]) -> Response:
        inicio = time.perf_counter()
        estado = 500
        try:
            respuesta = await siguiente(peticion)
            estado = respuesta.status_code
            return respuesta
        finally:
            DURACION_PETICIONES.labels(peticion.method, ruta_de(peticion), str(estado)).observe(time.perf_counter() - inicio)


def puerto_metricas() -> int:
    """METRICAS_PUERTO: -1 apaga el servidor de métricas."""
    valor = os.getenv("METRICAS_PUERTO", "9464")
    try:
        puerto = int(valor)
    except ValueError as error:
        raise ValueError(f"METRICAS_PUERTO no es un puerto válido: {valor}") from error
    if puerto < -1 or puerto > 65535:
        raise ValueError(f"METRICAS_PUERTO no es un puerto válido: {valor}")
    return puerto


def iniciar_servidor_metricas(puerto: int):  # noqa: ANN201 (tipos internos de prometheus_client)
    """Abre el servidor de métricas en un hilo aparte; devuelve (servidor, hilo)."""
    return start_http_server(puerto, registry=REGISTRO)
