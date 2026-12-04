# tests/carga — Pruebas de rendimiento y carga (k6)

Scripts de **k6** para validar **RNF-06**: el 95 % de las peticiones responde en ≤ 0,5 s, con menos de 1 % de errores (escenario completo: 60 docentes y 400 estudiantes durante 15 minutos).

| Script | Qué mide | Estado |
|---|---|---|
| [`tablero-estudiante.js`](tablero-estudiante.js) | Tablero del estudiante con 500 usuarios virtuales (T1204-A, RF-28, RF-37) | Listo |
| `baseline.js` | Línea base con 100 usuarios virtuales en login y libreta de calificaciones (T1126-A) | Pendiente |
| — | Carga, pico, estrés y resistencia con Prometheus y Grafana (T0107-A, sprint 9) | Pendiente |

El job `infra` del CI comprueba que k6 acepte cada script (`k6 inspect`). Las corridas no van en el CI: necesitan un ambiente levantado.

## Tablero del estudiante (T1204-A)

Cada usuario virtual es un estudiante. Inicia sesión una vez y abre su tablero cada 5 a 10 segundos, como en clase:
- **Subida:** 2 minutos hasta 500 usuarios.
- **Meseta:** 5 minutos.
- **Bajada:** 30 segundos.

| Umbral | Requisito |
|---|---|
| `http_req_duration{tipo:tablero}` p95 ≤ 500 ms | RNF-06 |
| `http_req_failed{tipo:tablero}` < 1 % y `tablero_errores` < 1 % | RNF-06 |
| `tablero_solo_lo_propio` = 100 %: cada estudiante recibe solo sus notas, también bajo carga | RNF-04 |
| `http_req_duration{tipo:login}` p95 < 5 s (informativo: Argon2id es caro a propósito) | — |

**Qué se mide.** Si el servicio ya tiene `GET /reportes/mi-tablero` (T1204-M), se mide ese endpoint (modo `mi-tablero`). Mientras no exista, se miden las dos llamadas que hoy arman el tablero, en paralelo como las haría la PWA: `GET /api/identidad/auth/me` y `GET /api/academico/calificaciones` (modo `compuesto`). El script lo detecta solo.

**Cómo correrlo** (con Docker; no hace falta instalar k6):

1. Levantar el stack (`infra/README.md`) y cargar los datos ficticios (`infra/datos-prueba/README.md`).
2. Correr el script desde la raíz del repositorio:

```bash
docker run --rm -v "$PWD:/repo" -w /repo \
  -e BASE_URL=https://host.docker.internal -e CLAVE_DATOS_PRUEBA=<clave de los datos de prueba> \
  -e PREPARAR_DATOS=1 grafana/k6:2.4.0 run tests/carga/tablero-estudiante.js
```

| Variable | Por defecto | Para qué |
|---|---|---|
| `BASE_URL` | `https://localhost` | Gateway del ambiente. Con `localhost` o `host.docker.internal` acepta el certificado autofirmado; con otro dominio lo valida |
| `CLAVE_DATOS_PRUEBA` | (obligatoria) | La clave de las cuentas de prueba, que se comparte por el canal del equipo |
| `VUS`, `SUBIDA`, `DURACION` | 500, 2m, 5m | Tamaño y duración |
| `PENSAR_MIN`, `PENSAR_MAX` | 5, 10 | Segundos entre una apertura del tablero y la siguiente |
| `PREPARAR_DATOS` | — | Con `1`, crea 12 asignaciones y 36 notas ficticias para que el tablero tenga datos (puede repetirse). Solo en ambientes de prueba |

El reporte queda en `tests/carga/reportes/tablero-estudiante.md` y `.json` (ignorados por git; van a la carpeta del sprint en el Drive).

### Resultado (04/12/2026, stack local)

Modo `compuesto` (todavía no existe `mi-tablero`), 500 usuarios virtuales con las 12 cuentas de estudiante de los datos de prueba, a través del gateway con TLS:

| Medida | Valor | RNF-06 |
|---|---|---|
| Peticiones | 50 739 (110,6 por segundo en promedio) | — |
| Tablero: mediana / p95 / p99 / máximo | 13 / **44** / 86 / 575 ms | p95 ≤ 500 ms ✅ |
| Tablero: errores | **0 %** | < 1 % ✅ |
| Solo sus propias notas | **100 %** de 25 118 tableros | RNF-04 ✅ |
| Inicio de sesión p95 | 293 ms | — |
| Respuestas 429 del gateway | 0 | — |

**Límites de esta medición:**
- Corrió en un equipo de desarrollo, con k6 y los 10 contenedores en la misma máquina. La medición de RNF-06 es en el ambiente de pruebas (CP-N06, sprint 9).
- Las 12 cuentas se comparten entre 500 sesiones.
- Mide el tablero de hoy (`auth/me` y notas); `mi-tablero` agregará asistencia y horario.

**Hallazgo: el límite de peticiones del gateway queda justo para un colegio detrás de una IP.** `limite-peticiones` permite 100 peticiones por segundo por IP (ráfaga de 200) y **cada ruta lleva su propio contador**.
- **Lo que se midió:** con 300 por segundo sobre una sola ruta, el gateway respondió 2815 veces 429 y solo 1686 veces 200.
- **Por qué no hubo 429 en la prueba del tablero:** sus dos llamadas van por rutas distintas (`/api/identidad` y `/api/academico`) y cada una quedó por debajo de 100 por segundo.
- **Por qué es un riesgo:** el colegio entero sale a internet con una sola IP. Si 500 estudiantes abren el tablero cada 2 o 3 segundos (por ejemplo, al empezar una clase), o se suman los 60 docentes, una ruta pasaría de 100 por segundo y empezarían los 429.
- **Recomendación** (para decidir con el equipo antes del sprint 9):
  - medir en el servidor de pruebas;
  - limitar por cuenta, con la cabecera `Authorization` como criterio, y no solo por IP;
  - o subir el límite por IP para la red del colegio.
