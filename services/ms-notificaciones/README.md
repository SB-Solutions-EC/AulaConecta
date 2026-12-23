# ms-notificaciones

Microservicio de notificaciones y consentimiento de AulaConecta en **FastAPI + Python 3.12** con **SQLAlchemy + Alembic** (`db_notificaciones`) y **RabbitMQ**. Expone `/health` (`{"status":"UP"}`) y aplica automáticamente el esquema inicial en `db_notificaciones` con Alembic al arrancar.

- **Contrato OpenAPI v0:** [openapi/ms-notificaciones.yaml](../../openapi/ms-notificaciones.yaml)
- **Modelo de datos y canales:** [docs/arquitectura/modelo_datos.md](../../docs/arquitectura/modelo_datos.md) y [docs/arquitectura/plantillas_whatsapp.md](../../docs/arquitectura/plantillas_whatsapp.md)

| Cuándo | Qué se construye |
|---|---|
| Sprint 3 (26/10) | Contrato OpenAPI v0 y estructura en el monorepo |
| Sprint 3 (27/10) | Esqueleto en FastAPI con `/health` y pruebas con `pytest` |
| Sprint 3 (28/10) | `db_notificaciones` con Alembic (`alembic/versions/0001_init.py`) y RabbitMQ en `docker-compose.yml` |
| Sprint 4 (06/11) | Validación del JWT de ms-identidad, roles y pruebas `pytest` de autorización (T1106-M) |
| Sprint 5 (16/11) | Datos de prueba ficticios: `python -m app.semilla` crea los contactos de [infra/datos-prueba](../../infra/datos-prueba) (T1116-M) |
| Sprint 8 (23/12) | Consumidor de RabbitMQ con reintentos y cola de errores (T1223-A) |
| Sprint 8 | Contactos, consentimiento, canales Push/WhatsApp e historial |

## Autenticación y roles

Los endpoints (salvo `/health`) exigen el token de acceso de ms-identidad (`Authorization: Bearer ...`). La validación está en [app/seguridad.py](app/seguridad.py) y se usa como dependencia de FastAPI:

```python
@aplicacion.get("/plantillas")
def listar(usuario: Annotated[UsuarioToken, Depends(requiere_roles("ADMIN", "SECRETARIA", "DOCENTE"))]): ...
```

Solo se acepta RS256 con un kid del JWKS de ms-identidad (`AULACONECTA_JWKS_URL`, por defecto `http://ms-identidad:8080/.well-known/jwks.json`); las llaves se guardan 10 minutos. Un token inválido, vencido, de otro emisor o audiencia, o de servicio responde `401 NO_AUTORIZADO`; la clave inicial sin cambiar, `403 CAMBIO_CLAVE_PENDIENTE`; un rol no permitido, `403 ACCESO_DENEGADO`. Todos los errores tienen la forma ErrorApi `{codigo, mensaje, timestamp}`.

| Endpoint | Roles |
|---|---|
| `GET /plantillas` | ADMIN, SECRETARIA, DOCENTE |

Las pruebas ([tests/test_autorizacion.py](tests/test_autorizacion.py)) generan llaves RSA en cada ejecución y publican el JWKS en un servidor local.

## WhatsApp Cloud API (T1221-A)

El nivel 3 (envío automático) se configura con variables `WHATSAPP_*` que [app/whatsapp_config.py](app/whatsapp_config.py) valida al arrancar: sin ninguna, el nivel queda apagado; con todas bien escritas, el log muestra el número y la versión de la API; con algunas o con un formato inválido, el servicio no arranca y el error nombra las variables, nunca sus valores. Cómo crear la cuenta de prueba y guardar los secretos: [docs/arquitectura/whatsapp_cloud_api.md](../../docs/arquitectura/whatsapp_cloud_api.md).

## Consumidor de eventos y cola de errores (T1223-A)

Si existe `RABBITMQ_URL`, al arrancar se abre un hilo que consume `notificaciones.avisos` ([app/consumidor.py](app/consumidor.py)). Sin esa variable (por ejemplo en las pruebas) no se conecta a nada. Si RabbitMQ se cae, reintenta la conexión con espera creciente (1, 2, 5, 10 y 30 s).

| Qué pasa con el mensaje | A dónde va |
|---|---|
| Se procesa bien | Se guarda en `evento_recibido` y recién después se confirma (`ack`). Si llega repetido, se confirma sin procesarlo |
| El mensaje está mal formado (no es JSON, `message_id` no es un UUID, tipo desconocido, más de 64 KB) | Directo a `notificaciones.avisos.dlq`: reintentar no lo arreglaría |
| Falla el procesamiento | A `notificaciones.avisos.reintento.1`, `.2` o `.3` (espera de 10 s, 1 min y 5 min) y vuelve a la cola principal |
| Falla otra vez tras 3 reintentos | A `notificaciones.avisos.dlq` con la cabecera `x-error` (solo la clase del error) y `x-intentos` |

**Contrato del evento.** Quien publica en `aulaconecta.eventos` con la clave `academico.promedio_bajo` o `academico.falta_registrada` debe poner el UUID del evento en la propiedad `message_id` (es la clave de la idempotencia) y un objeto JSON en el cuerpo. El consumidor declara la topología al conectarse; el publicador debe declarar también el exchange (`topic`, durable).

Los registros llevan el id y el tipo del evento, nunca su contenido (trae nombres de menores). Métrica: `notificaciones_eventos_consumidos_total{resultado}` con `procesado`, `duplicado`, `reintento` y `error`.

**Qué hace hoy con el evento.** Solo lo registra: [app/avisos.py](app/avisos.py) es el enganche donde se conectan la búsqueda del contacto autorizado y la creación del aviso.

**Pruebas.** `tests/test_consumidor.py` usa un canal falso. `tests/test_consumidor_rabbitmq.py` corre contra un RabbitMQ real y se omite sin `RABBITMQ_TEST_URL`; en el CI hay un RabbitMQ efímero y el resultado queda en el resumen del job. Para correrlas en local: `docker run -d --name rmq-prueba -p 127.0.0.1:5672:5672 rabbitmq:3.13-management-alpine` y `RABBITMQ_TEST_URL=amqp://guest:guest@127.0.0.1:5672/%2F` (la cuenta `guest` solo entra desde dentro del contenedor: para usarla desde tu equipo crea otra con `RABBITMQ_DEFAULT_USER` y `RABBITMQ_DEFAULT_PASS`).

## Métricas (T1202-A)

`prometheus-client` en el puerto interno `METRICAS_PUERTO` (9464; `-1` lo apaga), que se abre al arrancar la aplicación (`app/metricas.py`). No van por el puerto 8000, que el gateway publica en `/api/notificaciones/*` (`tests/test_metricas.py`).

## Cómo ejecutarlo

Con Python 3.12 en local:

```bash
cd services/ms-notificaciones
python -m venv .venv
# En Linux/macOS: source .venv/bin/activate | En Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

Ejecutar migraciones manualmente con Alembic:

```bash
export DATABASE_URL="postgresql+psycopg://usr_notificaciones:cambiar-notificaciones-local@localhost:5432/db_notificaciones"
alembic upgrade head
```

Ejecutar pruebas unitarias y de migración con cobertura:

```bash
pytest --cov=app --cov-report=xml
```

Con Docker, junto con el gateway, PostgreSQL y RabbitMQ (ver [infra/](../../infra)):

```bash
cp infra/.env.example infra/.env     # solo la primera vez
docker compose -f infra/docker-compose.yml up --build
curl -k https://localhost/api/notificaciones/health
```

Responsables del área: @cmbonifaz (esqueleto y migración inicial) y @cmacuna7 (módulo).
