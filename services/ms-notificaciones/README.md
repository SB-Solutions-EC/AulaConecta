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
| `GET /contactos` | ADMIN y SECRETARIA (todos); REPRESENTANTE (solo los suyos) |
| `POST /contactos` | ADMIN, SECRETARIA |
| `PATCH /contactos/{id}/consentimiento` | ADMIN y SECRETARIA (todos); REPRESENTANTE (solo los suyos; uno ajeno responde 404) |

**De quién es un contacto.** "Los suyos" compara `representante_usuario_id` (la cuenta de ms-identidad, `persona.usuario_id` en ms-academico) con el `sub` del token. `representante_id` es la `PERSONA` de ms-academico y no da acceso. `POST /contactos` exige `representanteUsuarioId`; el servicio guarda el que envía el personal, sin comprobarlo contra ms-identidad.

**Límites conocidos.** Los contactos anteriores a la migración `0005_contacto_repr_usuario` no tienen `representante_usuario_id`: solo los ven ADMIN y SECRETARIA hasta que se complete ese dato. DOCENTE no tiene acceso: este servicio no puede comprobar quiénes son sus estudiantes.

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

## Consentimiento: a quién se le avisa (T1224-A)

[app/consentimiento.py](app/consentimiento.py) es la única regla: se avisa solo con autorización registrada (`autoriza_avisos` y `fecha_autorizacion`) y sin una baja posterior a ella. Cualquier otra cosa deniega. Se aplica dos veces:

1. **Al registrar el aviso** ([app/avisos.py](app/avisos.py), dentro de la transacción del consumidor): sin autorización el aviso queda `SIN_AUTORIZACION` con el motivo y no se prepara ningún mensaje. Con número inválido queda `FALLIDA`. Para el nivel 2 (WhatsApp asistido) el aviso queda `PREPARADA`.
2. **Justo antes de enviar** (`enviar_pendientes`, fuera de la transacción): el representante pudo darse de baja mientras el aviso esperaba. Solo entonces se llama al `Emisor`; la reserva pasa el aviso a `ENVIANDO` con un `UPDATE` condicional por versión, así que dos instancias no lo envían dos veces y el cierre (`ENVIADA`, `EN_COLA` para reintentar o `FALLIDA`) solo se escribe si el aviso sigue `ENVIANDO`. Un fallo del proveedor reintenta hasta 3 veces y queda `FALLIDA`.

**Autorizar y revocar** ([app/contactos.py](app/contactos.py)). Autorizar registra `fecha_autorizacion` y deja un aviso `CONFIRMACION_AUTORIZACION` en estado `PREPARADA`; revocar registra `fecha_baja` y pasa a `SIN_AUTORIZACION` los avisos `PREPARADA` y `EN_COLA` del contacto. El cambio es condicional por `version` (409 si no coincide). La confirmación no guarda los nombres que pide la plantilla: el contacto no los tiene.

**Contrato del evento.** El cuerpo trae `estudianteId` (UUID), `periodo` (por ejemplo `2026-T1`) y una cadena por cada variable de la plantilla: `representante`, `estudiante`, `materia` y, en la falta, `fecha` (sin notas exactas, RNF-05; ver [plantillas_whatsapp.md](../../docs/arquitectura/plantillas_whatsapp.md)). Opcionalmente trae `representanteId` (UUID de la persona representante, `Contacto.representante_id`): el editor de eventos publica un evento por representante y entonces solo se avisa a los contactos de ese representante (si falta, a todos los del estudiante; si no es un UUID, va a la cola de errores). Si falta algo, el evento va a la cola de errores sin reintentos. El aviso es único por contacto, motivo, canal y periodo (RF-34).

**Límites que se aceptan y se documentan.**

- Entre la comprobación y la llamada al proveedor pasan milisegundos: una baja que llegue en esa ventana no alcanza a detener ese envío.
- Un aviso que queda `ENVIANDO` porque el proceso murió **no se reenvía**: Meta pudo haberlo aceptado. Un barrido que lo pase a `POR_REVISAR` tras un tiempo (y que lo revise una persona) es seguimiento pendiente.
- Un aviso `PREPARADA` (nivel 2) puede esperar días: quien lo abra para enviarlo debe volver a llamar a `evaluar()` en ese momento, igual que `enviar_pendientes`.
- El `Emisor` real debe tener timeout explícito (lo exige su docstring).
- Las variables no admiten notas, enlaces, caracteres de control ni Unicode invisible (`app/avisos.py`); el nombre del representante hoy viene del evento y no del contacto: pendiente cuando `Contacto` guarde el nombre.

**Qué falta.** Hoy el servicio solo prepara el nivel 2. El adaptador de WhatsApp Cloud API (un `Emisor`) y el ciclo que llame a `enviar_pendientes` se conectan cuando se active el nivel 3; la guarda ya está delante. Las pruebas ([tests/test_consentimiento.py](tests/test_consentimiento.py)) usan un emisor simulado y su resultado queda en el resumen del job del CI.

## Historial de notificaciones (RF-33)

`GET /notificaciones` ([app/historial.py](app/historial.py), contrato `listarNotificaciones`).

- **Autorización (servidor, denegada por defecto).** `ADMIN` y `SECRETARIA` ven todo. `REPRESENTANTE` solo los avisos de sus contactos (`Contacto.representante_usuario_id` = cuenta del token; sin cuenta válida, lista vacía) y, para él, `claveAntiduplicado`, `enviadaPorUsuarioId`, `idMensajeProveedor` y `enlaceWaMe` van en `null`. Otro rol, incluido `DOCENTE` y `ESTUDIANTE`: `403 ACCESO_DENEGADO`; sin token: `401`. Decisión: DOCENTE queda fuera porque este servicio no sabe qué estudiantes tiene cada docente. Seguimiento: acceso de docente/secretaría con el enlace asistido.
- **Filtros** (combinables): `estudianteId`, `contactoId`, `canal`, `motivo`, `estado`. Un valor inválido responde `400 VALIDACION` con el formato de error del servicio.
- **Paginación.** `desde` (posición, 0 por defecto, máximo 1000000) y `limite` (1 a 100, 50 por defecto), como `openapi/ms-academico.yaml`. Orden fijo: `creadaEn` y `id` descendentes. Una sola consulta (join con contacto, plantilla y evento).
- **`enlaceWaMe`.** Solo para el personal y solo si `canal = WHATSAPP_ASISTIDO` y `estado = PREPARADA`: `https://wa.me/<número, solo dígitos>?text=<texto de la plantilla con sus variables, codificado>`. Las variables salen del evento y pasan por las mismas validaciones del envío. Es `null` si falta el evento (por ejemplo `CONFIRMACION_AUTORIZACION`, que no guarda nombres), si los datos no son válidos o si el número no lo es; un aviso raro nunca produce un 500. No se registran en logs números, mensajes ni nombres.
- **Envío asistido.** `GET /notificaciones/pendientes`, `marcar-enviada-manual` (estado `ENVIADA_MANUAL`), `descartar` (`DESCARTADA`), `GET /notificaciones/registro` (auditoría: puesto, fecha, número y texto enviado) y `GET/PUT /numero-institucional` (secretaría y, opcional, vicerrectorado; cambiarlos, solo `ADMIN`). Pantalla «Envío de avisos» de la PWA.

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
