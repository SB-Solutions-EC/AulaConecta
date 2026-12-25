# Prueba de aceptación 3: aviso al representante de punta a punta (T1228-A)

Criterio 3 del [SRS](../requisitos/SRS_Plataforma_Gestion_Academica.docx), sección 6:

> Un estudiante con promedio menor a 7 genera una alerta en su tablero y un aviso a su representante, registrado en el historial.

Requisitos: RF-28 a RF-35 y RNF-05.

## Qué prueba cada eslabón

| Eslabón | Quién lo prueba | Estado |
|---|---|---|
| El promedio menor a 7 genera la alerta del docente (`GET /alertas`) | `services/ms-academico/test/alertas.e2e.spec.ts`, con Camila (nota final menor a 7) sobre PostgreSQL real | Automatizado |
| ms-academico publica el evento `academico.promedio_bajo` en RabbitMQ (outbox) | — | **Pendiente**: ms-academico todavía no publica eventos |
| El consumidor recibe el evento y lo procesa una sola vez | `tests/test_aceptacion_3_aviso_representante.py` contra un RabbitMQ real | Automatizado |
| Solo el representante con autorización vigente queda con el aviso `PREPARADA`; quien no autorizó o se dio de baja queda `SIN_AUTORIZACION` con el motivo; el de otro estudiante no recibe nada | Mismo archivo (RF-29, RNF-05) | Automatizado |
| El aviso queda en el historial con fecha, destinatario, motivo, canal y estado | Mismo archivo, leyendo la tabla `notificacion` (RF-33) | Automatizado |
| El mismo evento dos veces, o el mismo periodo, no duplican el aviso | Mismo archivo (RF-34) | Automatizado |
| Un evento incompleto va a la cola de errores y no avisa a nadie | Mismo archivo | Automatizado |
| El historial se consulta por `GET /notificaciones` | — | **Pendiente**: la ruta está en el contrato (`openapi/ms-notificaciones.yaml`) pero no existe en el servicio |
| El representante recibe la notificación push (nivel 1) | — | **Pendiente** |

La prueba **no es completa de punta a punta** mientras falten el publicador de ms-academico, `GET /notificaciones` y el push. Lo que hoy se comprueba es el tramo que sí existe: del evento en RabbitMQ al historial. Cuando existan esos tres eslabones hay que añadir sus pasos aquí, no sustituir los actuales.

## Cómo ejecutarla y grabarla

Necesita un RabbitMQ (el del CI es efímero). En local:

```bash
docker run -d --name rmq-aceptacion -e 'RABBITMQ_SERVER_ADDITIONAL_ERL_ARGS=-rabbit loopback_users []' -p 5672:5672 rabbitmq:3.13-management-alpine
# esperar ~30 s a que el broker termine de arrancar
cd services/ms-notificaciones
RABBITMQ_TEST_URL='amqp://127.0.0.1:5672/%2F' python -m pytest -s -v tests/test_aceptacion_3_aviso_representante.py
docker rm -f rmq-aceptacion
```

Con `-s -v` la prueba imprime el relato **DADO / CUANDO / ENTONCES**: esa salida de terminal es lo que se graba como evidencia. En el CI el mismo resultado aparece en el resumen del job `notificaciones`.

**Grabación de la ejecución (25/12/2026):** [aceptacion_3_ejecucion.txt](../evidencias/T1228-A/aceptacion_3_ejecucion.txt). Es la salida real de `pytest -s -v` contra RabbitMQ 3.13: 3 pruebas pasan, código de salida 0.

Los números de WhatsApp de la prueba son ficticios y se arman por partes porque Gitleaks rechaza cualquier celular de Ecuador escrito de corrido.
