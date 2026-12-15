"""Genera el panel de Grafana de AulaConecta (T1202-A): grafana/dashboards/aulaconecta.json.

El panel se versiona como archivo y Grafana lo carga al arrancar (provisioning); para cambiarlo se edita este
script y se vuelve a generar, así el JSON nunca se toca a mano:

    python infra/monitoreo/generar_panel.py             # escribe el JSON
    python infra/monitoreo/generar_panel.py --verificar # falla si el JSON no coincide con el script (lo corre el CI)

Las métricas de HTTP tienen dos nombres: ms-academico y ms-notificaciones publican
http_server_request_duration_seconds (con la etiqueta `estado`) y ms-identidad, con Micrometer,
http_server_requests_seconds (con `status`). Cada consulta une las dos.
"""

import argparse
import json
import sys
from pathlib import Path

ARCHIVO = Path(__file__).with_name("grafana") / "dashboards" / "aulaconecta.json"
FUENTE = {"type": "prometheus", "uid": "prometheus-aulaconecta"}
SERVICIOS = 'job=~"ms-.*"'

PETICIONES = (
    f'sum by (job) (rate(http_server_request_duration_seconds_count{{{SERVICIOS}}}[1m]))'
    f' or sum by (job) (rate(http_server_requests_seconds_count{{{SERVICIOS}}}[1m]))'
)
LATENCIA_P95 = (
    f'histogram_quantile(0.95, sum by (job, le) (rate(http_server_request_duration_seconds_bucket{{{SERVICIOS}}}[5m])))'
    f' or histogram_quantile(0.95, sum by (job, le) (rate(http_server_requests_seconds_bucket{{{SERVICIOS}}}[5m])))'
)
ERRORES_5XX = (
    f'sum by (job) (rate(http_server_request_duration_seconds_count{{{SERVICIOS},estado=~"5.."}}[5m]))'
    f' or sum by (job) (rate(http_server_requests_seconds_count{{{SERVICIOS},status=~"5.."}}[5m]))'
)
MEMORIA = f'process_resident_memory_bytes{{{SERVICIOS}}} or sum by (job) (jvm_memory_used_bytes{{{SERVICIOS}}})'
CPU = f'sum by (job) (rate(process_cpu_seconds_total{{{SERVICIOS}}}[1m])) or sum by (job) (process_cpu_usage{{{SERVICIOS}}})'
ACIERTOS_CACHE = (
    'sum(rate(aulaconecta_cache_tablero_total{resultado="acierto"}[5m]))'
    ' / sum(rate(aulaconecta_cache_tablero_total{resultado=~"acierto|fallo"}[5m]))'
)
CACHE_POR_RESULTADO = 'sum by (resultado) (rate(aulaconecta_cache_tablero_total[5m]))'


def objetivo(expresion: str, leyenda: str = "{{job}}") -> dict:
    return {"datasource": FUENTE, "expr": expresion, "legendFormat": leyenda, "refId": "A"}


def panel(numero: int, titulo: str, tipo: str, expresion: str, posicion: tuple[int, int, int, int], unidad: str,
          descripcion: str, leyenda: str = "{{job}}", extra: dict | None = None) -> dict:
    x, y, ancho, alto = posicion
    datos = {
        "id": numero,
        "title": titulo,
        "description": descripcion,
        "type": tipo,
        "datasource": FUENTE,
        "gridPos": {"x": x, "y": y, "w": ancho, "h": alto},
        "targets": [objetivo(expresion, leyenda)],
        "fieldConfig": {"defaults": {"unit": unidad}, "overrides": []},
        "options": {},
    }
    if extra:
        datos.update(extra)
    return datos


def construir() -> dict:
    servicios_arriba = panel(
        1, "Servicios arriba", "stat", f"up{{{SERVICIOS}}}", (0, 0, 8, 4), "none",
        "1 si Prometheus puede leer las métricas del servicio; 0 si está caído o no responde.",
        extra={
            "fieldConfig": {
                "defaults": {
                    "unit": "none",
                    "mappings": [{"type": "value", "options": {"0": {"text": "CAÍDO", "color": "red"}, "1": {"text": "ARRIBA", "color": "green"}}}],
                    "thresholds": {"mode": "absolute", "steps": [{"color": "red", "value": None}, {"color": "green", "value": 1}]},
                },
                "overrides": [],
            },
            "options": {"colorMode": "background", "graphMode": "none", "textMode": "value_and_name"},
        },
    )
    return {
        "uid": "aulaconecta-servicios",
        "title": "AulaConecta · servicios y caché del tablero",
        "description": "Métricas de ms-identidad, ms-academico y ms-notificaciones, y caché Redis del tablero (T1202-A, RNF-06)",
        "tags": ["aulaconecta", "rnf-06"],
        "timezone": "browser",
        "schemaVersion": 39,
        "version": 1,
        "editable": False,
        "refresh": "30s",
        "time": {"from": "now-1h", "to": "now"},
        "panels": [
            servicios_arriba,
            panel(2, "Aciertos de la caché del tablero", "stat", ACIERTOS_CACHE, (8, 0, 8, 4), "percentunit",
                  "Proporción de consultas del tablero del Administrador que salieron de Redis sin recalcular.", leyenda="aciertos"),
            panel(3, "Errores 5xx por segundo", "stat", f"sum({ERRORES_5XX}) or vector(0)", (16, 0, 8, 4), "reqps",
                  "Respuestas 5xx de los tres servicios juntos; debería estar en 0.", leyenda="5xx"),
            panel(4, "Peticiones por segundo", "timeseries", PETICIONES, (0, 4, 12, 8), "reqps",
                  "Peticiones HTTP que atiende cada servicio."),
            panel(5, "Latencia p95", "timeseries", LATENCIA_P95, (12, 4, 12, 8), "s",
                  "El 95 % de las peticiones tarda menos que esto: RNF-06 pide ≤ 0,5 s (60 docentes y 400 estudiantes)."),
            panel(6, "Errores 5xx por servicio", "timeseries", ERRORES_5XX, (0, 12, 12, 8), "reqps",
                  "Respuestas 5xx por segundo de cada servicio."),
            panel(7, "Caché del tablero por resultado", "timeseries", CACHE_POR_RESULTADO, (12, 12, 12, 8), "reqps",
                  "Aciertos, fallos, errores (Redis no responde y se calcula igual) e invalidaciones.", leyenda="{{resultado}}"),
            panel(8, "Memoria", "timeseries", MEMORIA, (0, 20, 12, 8), "bytes",
                  "Memoria residente (Node.js y Python) o memoria de la JVM (ms-identidad)."),
            panel(9, "CPU", "timeseries", CPU, (12, 20, 12, 8), "percentunit",
                  "Uso de CPU de cada proceso."),
        ],
    }


def principal() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--verificar", action="store_true", help="comprobar el archivo sin escribirlo")
    contenido = json.dumps(construir(), ensure_ascii=False, indent=2) + "\n"
    if parser.parse_args().verificar:
        if not ARCHIVO.exists() or ARCHIVO.read_text(encoding="utf-8") != contenido:
            sys.exit(f"{ARCHIVO.name} no coincide con generar_panel.py: vuelve a generarlo")
        print(f"{ARCHIVO.name} está al día")
        return
    ARCHIVO.write_text(contenido, encoding="utf-8", newline="\n")
    print(f"{ARCHIVO.name}: {len(construir()['panels'])} paneles")


if __name__ == "__main__":
    principal()
