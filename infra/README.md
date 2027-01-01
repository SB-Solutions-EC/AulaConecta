# infra — infraestructura

Archivos para levantar y desplegar AulaConecta.

| Archivo | Para qué |
|---|---|
| `docker-compose.yml` | Levanta en local el gateway, los microservicios, la PWA, RabbitMQ y PostgreSQL (sprint 3) |
| `docker-compose.datos-prueba.yml` | Opcional: carga las 24 cuentas y los datos ficticios en el stack local (ver más abajo) |
| `traefik/` | Configuración del gateway: TLS, rutas y límite de peticiones (sprint 3) |
| `postgres/init.sql` | Crea las tres bases y un usuario por servicio |
| `gotenberg` en `docker-compose.yml` | Convierte documentos Word a PDF para RF-15; solo accesible por la red interna |
| `monitoreo/` | Prometheus, Grafana y el panel de los 3 servicios (T1202-A) |
| `rabbitmq/` | Configuración e inicialización de RabbitMQ (`aulaconecta.eventos`, `notificaciones.avisos` y DLQ) |
| [`despliegue/`](despliegue/README.md) | Ambiente de pruebas con despliegue continuo desde `test`: VM por SSH, imágenes de GHCR, datos de prueba y e2e (T1116-A) |

## Levantar el stack local

Solo se necesita Docker. Desde la raíz del repositorio:

```bash
cp infra/.env.example infra/.env                         # solo la primera vez; cambia las claves
docker compose -f infra/docker-compose.yml up --build -d
curl -k https://localhost/api/identidad/health           # {"status":"UP"}
curl -k https://localhost/api/notificaciones/health      # {"status":"UP"}
curl -k https://localhost/health                         # {"status":"UP"}
docker compose -f infra/docker-compose.yml down
```

Usa los puertos 80 y 443 del equipo; si otro programa los ocupa, hay que cerrarlo. El certificado de `localhost` es autofirmado: `curl` necesita `-k` y el navegador muestra una advertencia. Lo genera el servicio `certificados` al arrancar y queda en un volumen de Docker, nunca en el repositorio.

## Entrar a la aplicación con datos de prueba

El stack levanta todo: la PWA (frontend) y los tres microservicios detrás del gateway. Con las bases vacías no hay cuentas, así que para probar la aplicación se cargan los datos ficticios de [datos-prueba](datos-prueba/README.md), solo en local:

```bash
# CLAVE_DATOS_PRUEBA va en infra/.env (al menos 12 caracteres): es la clave de las 24 cuentas ficticias
F="-f infra/docker-compose.yml -f infra/docker-compose.datos-prueba.yml --profile datos-prueba"
for s in semilla-identidad semilla-academico semilla-notificaciones; do
  docker compose $F run --rm --no-deps $s
done
```

Después abre `https://localhost` (el navegador avisa del certificado autofirmado) y entra con `rosa.prueba` (administrador), `marta.ficticia` (docente) o `diego.inventado` (representante) y la clave `CLAVE_DATOS_PRUEBA`. Con `camila.inventado` o su representante `diego.inventado` aparece la alerta de promedio menor a 7. Los scripts se pueden repetir y se niegan a correr con `NODE_ENV=production` o `ENTORNO=production`. Las demás cuentas están en [datos-prueba](datos-prueba/README.md).

Para comprobar el stack con un navegador real: `E2E_BASE_URL=https://localhost E2E_CLAVE_PRUEBA=<la clave> npx playwright test e2e/login.spec.ts` desde `apps/pwa`. Con el stack levantado, el servidor de desarrollo de la PWA reenvía `/api` a este gateway: para las pruebas con mocks de Playwright sin esa conexión, usa `AULACONECTA_GATEWAY=http://127.0.0.1:9`.

La clave RSA con la que ms-identidad firma los tokens la genera el servicio `clave-jwt` (`identidad/generar_clave_jwt.sh`) del mismo modo: 3072 bits, en un volumen de Docker y legible solo por el usuario de ms-identidad. Se conserva entre reinicios; `down -v` la borra y los tokens anteriores dejan de valer. En los ambientes desplegados llega como secreto.

El secreto con el que ms-academico pide tokens de servicio a ms-identidad (T1110-A) lo genera el servicio `secretos-servicio` (`identidad/generar_secretos_servicio.sh`): 256 bits al azar en el volumen `secreto-ms-academico`, que solo monta ms-academico. ms-identidad recibe únicamente su SHA-256, en el volumen `hashes-servicio`. Para rotarlo: `docker volume rm aulaconecta_secreto-ms-academico` y volver a levantar el stack. El gateway responde 403 a `/api/identidad/oauth/*`: los tokens de servicio solo se piden por la red interna.

## Caché y monitoreo (T1202-A, RNF-06)

| Servicio | Para qué | Acceso |
|---|---|---|
| `redis` | Caché del tablero del Administrador (RF-25). Solo memoria (64 MB, sin guardar en disco) | Solo la red interna. ACL: con `REDIS_PASSWORD`, solo las llaves `tablero:*` y sin comandos de administración ni peligrosos (`CONFIG`, `FLUSHALL`, `KEYS`…) |
| `prometheus` | Lee cada 15 s las métricas de los 3 servicios y las guarda 7 días | Solo la red interna; sin API de administración |
| `grafana` | Panel «AulaConecta · servicios y caché del tablero» | `http://127.0.0.1:3001`, usuario `GRAFANA_ADMIN_USER` y `GRAFANA_ADMIN_PASSWORD` de `infra/.env`; sin registro ni acceso anónimo |

**Las métricas no salen por el gateway.** Cada servicio las publica en su **puerto interno 9464** (`GET /metrics`), distinto del que el gateway enruta en `/api/*`. Por el gateway, `/api/academico/metrics` y `/api/notificaciones/metrics` responden 404 y `/api/identidad/metrics` 401; el puerto 9464 tampoco se publica en el equipo. Las pruebas de cada servicio lo comprueban.

| Servicio | Métricas |
|---|---|
| ms-identidad | Micrometer: JVM, `http_server_requests_seconds` (con histograma para la p95) |
| ms-academico | `prom-client`: Node.js, `http_server_request_duration_seconds` y `aulaconecta_cache_tablero_total` (acierto, fallo, error, invalidación) |
| ms-notificaciones | `prometheus-client`: proceso, `http_server_request_duration_seconds` |

La ruta de cada petición se guarda como patrón (`/personas/:id`), nunca como la URL real: en las métricas no quedan ids ni datos de la consulta.

El panel (`monitoreo/grafana/dashboards/aulaconecta.json`) muestra servicios arriba, peticiones por segundo, latencia p95, errores 5xx, memoria, CPU y la caché del tablero. Se genera con `python infra/monitoreo/generar_panel.py` y no se edita a mano; el job `infra` del CI comprueba que esté al día, que Prometheus acepte su configuración (`promtool`) y que el compose se pueda interpretar.

Para ver el panel: levanta el stack, abre `http://127.0.0.1:3001`, entra con el usuario de Grafana y ve a *Dashboards → AulaConecta*. Los paneles de errores 5xx y de la caché se quedan vacíos mientras no haya errores ni consultas al tablero (el endpoint es de T1202-M).

En el ambiente de pruebas, `REDIS_PASSWORD` y `GRAFANA_ADMIN_PASSWORD` llegan desde el environment `pruebas`; `configurar_ambiente.sh claves` ya las genera.

## Conversión a PDF (T1216-A, RF-15)

`gotenberg` convierte documentos Word usando LibreOffice. Los servicios conectados a `interna` lo llaman en `http://gotenberg:3000/forms/libreoffice/convert`, enviando el documento como el campo multipart `files`. El contenedor no publica puertos, corre como usuario no root con el sistema de archivos de solo lectura y no puede descargar URLs (`API_DISABLE_DOWNLOAD_FROM=true`).

Para comprobar la conversión desde un contenedor conectado a `interna`:

```bash
curl --request POST http://gotenberg:3000/forms/libreoffice/convert \
  --form files=@planificacion.docx \
  --output planificacion.pdf
```

La evidencia generada con un documento sintético está en `docs/evidencias/T1216-A/ejemplo-planificacion.pdf`.

## PostgreSQL

Un servidor con tres bases y un usuario por servicio (`usr_identidad`, `usr_academico` y `usr_notificaciones`). Cada usuario solo puede conectarse a su base y ninguno puede crear bases ni usuarios. No publica puertos: solo se llega desde la red interna.

| Tema | Decisión |
|---|---|
| Claves | Por variables de entorno desde `infra/.env` (ignorado por git). `postgres/init.sql` las lee con `\getenv` |
| Creación | `postgres/init.sql` corre **una sola vez**, con el volumen vacío. Para aplicar un cambio en ese archivo o en las claves hay que borrar los datos: `docker compose -f infra/docker-compose.yml down -v` |
| Autenticación | Toda conexión exige contraseña (SCRAM-SHA-256), incluso dentro del contenedor |
| Migraciones | Las aplica cada servicio al arrancar, con su propio usuario: Flyway en ms-identidad, Prisma en ms-academico y Alembic en ms-notificaciones |
| Prisma | `usr_academico` no puede crear bases, así que `prisma migrate dev` necesita una `shadowDatabaseUrl`; `prisma migrate deploy` funciona sin cambios |
| Datos de prueba | Ficticios, para el ambiente de pruebas y las demostraciones: [datos-prueba/](datos-prueba/README.md) (T1116-M). Nunca en producción |

Para abrir una consola en una base:

```bash
docker compose -f infra/docker-compose.yml exec postgres sh -c 'PGPASSWORD=$POSTGRES_PASSWORD psql -U postgres -d db_identidad'
```

## RabbitMQ

El broker de eventos corre en la red `interna` (`rabbitmq:5672`). Su usuario sale de `RABBITMQ_USER` y `RABBITMQ_PASSWORD` de `infra/.env`. La topología la declara **ms-notificaciones** al conectarse (es idempotente) y vive en [consumidor.py](../services/ms-notificaciones/app/consumidor.py); quien publique en el exchange debe declararlo también.

- **Exchange:** `aulaconecta.eventos` (tipo `topic`, durable).
- **Cola principal:** `notificaciones.avisos` (enlazada a `academico.promedio_bajo`, `academico.falta_registrada` y `academico.tarea_baja`).
- **Reintentos con espera:** `notificaciones.avisos.reintento.1`, `.2` y `.3` (10 s, 1 min y 5 min). Un mensaje que falla espera en la cola que le toca y vuelve a `notificaciones.avisos`.
- **Cola de mensajes fallidos (DLQ):** `notificaciones.avisos.dlq`. Recibe lo mal formado y lo que agotó los 3 reintentos, con el motivo en la cabecera `x-error`.
- **Panel de administración local:** `http://127.0.0.1:15672` (ligado únicamente a `127.0.0.1`).

> **Por qué no `definitions.json`:** con `management.load_definitions` RabbitMQ no crea el usuario por defecto («Will not seed default virtual host and user: have definitions to load»), así que ni el panel ni los servicios podían autenticarse.

## Gateway

| Tema | Decisión |
|---|---|
| Configuración | `traefik/traefik.yml` (puntos de entrada) y `traefik/dinamico.yml` (rutas, middlewares y TLS) |
| Proveedor | Archivo, no Docker: el gateway no necesita acceso a `docker.sock` |
| Límite de peticiones | 100 por segundo por IP, con ráfaga de 200. Es alto porque todo el colegio puede salir por una misma IP; se ajusta con las pruebas de k6. El límite por usuario llega con la autenticación (T1105-A) |
| TLS | Solo TLS 1.2 o superior; HTTP redirige a HTTPS |

Para publicar otro servicio, agrega en `traefik/dinamico.yml` un router con su prefijo, un middleware `stripPrefix` y el servicio, y conéctalo en `docker-compose.yml` a la red `interna`, sin publicar puertos.

Contenedores, redes y puertos: [docs/arquitectura/c4.md](../docs/arquitectura/c4.md).

Responsable del área: @adarboleda.
