# Demostración de las notificaciones por WhatsApp (`T1229-C`)

Guía para la demostración del módulo de notificaciones del **Sprint 8** (`RF-29` a `RF-35`, `RNF-05`). Cubre lo que ya está integrado en `dev`: registro y verificación E.164 de contactos (`/contactos`), plantillas oficiales sin datos sensibles, consentimiento expreso y baja inmediata (`/consentimiento`), publicación asíncrona desde `ms-academico` (Outbox → RabbitMQ → `ms-notificaciones`), antiduplicados (`clave_antiduplicado`) y consulta del historial (`/avisos`).

Todos los datos y números mostrados son ficticios. **No incluyas en la demostración contraseñas, tokens de Meta ni números celulares reales.**

## 1. Preparación

Reconstruir y levantar los servicios involucrados (`ms-academico`, `ms-notificaciones`, `rabbitmq` y `pwa`):

```powershell
docker compose -f infra/docker-compose.yml up -d --build rabbitmq ms-academico ms-notificaciones pwa
```

Comprobar que las migraciones de `ms-notificaciones` (`0001` → `0005_contacto_representante_usuario`) y `ms-academico` se aplicaron sin error y que los contenedores estén `healthy`:

```powershell
docker compose -f infra/docker-compose.yml ps
```

Verificar los endpoints de salud a través del gateway:

```powershell
curl.exe -k https://localhost/api/notificaciones/health
curl.exe -k https://localhost/api/academico/health
```

*(Opcional, si se desea mostrar el envío real externo de prueba en Nivel 3)*: seguir el procedimiento seguro de [docs/pruebas/prueba_real_aviso.md](../pruebas/prueba_real_aviso.md) y [docs/arquitectura/whatsapp_cloud_api.md](../arquitectura/whatsapp_cloud_api.md) cargando los secretos únicamente en variables de sesión del terminal.

Cuentas de prueba utilizadas (la clave está en `infra/.env`, variable `CLAVE_DATOS_PRUEBA`, y no se muestra en pantalla):

| Rol | Usuario de prueba | Para qué se usa en la demostración |
|---|---|---|
| Administrador | `rosa.prueba` | Registrar contactos/consentimientos, verificar plantillas y consultar el historial completo |
| Docente | `marta.ficticia` | Generar eventos reales de promedio bajo (`< 7,00`) o falta sin justificar |
| Representante | `diego.inventado` | Ver únicamente los avisos de sus representados y ejecutar la baja (`No recibir avisos`) |

## 2. Guion paso a paso

1. **Contactos del representante y plantillas oficiales (`/contactos`, `RF-29`, `RNF-05`).**
   - Entrar como `rosa.prueba`, abrir **Contactos de WhatsApp**.
   - Ingresar un número celular ecuatoriano en formato local ficticio (por ejemplo `09XXXXXXXX`): la pantalla lo normaliza a formato internacional `+593 9XXXXXXXX` y rechaza números fijos.
   - Seleccionar las 3 plantillas oficiales (`Confirmación`, `Promedio bajo`, `Inasistencia`) y señalar el sello **Sin datos sensibles**: nunca viajan notas numéricas exactas, cédulas ni enlaces con parámetros.
2. **Consentimiento expreso y privacidad (`/consentimiento`, `RF-29`, `RNF-05`).**
   - Abrir **Consentimiento de avisos**.
   - Mostrar que los números aparecen enmascarados por defecto (`+593••••••XXX`) con botón para revelar/ocultar y el estado `Autorizado` con su fecha de registro.
3. **Aviso asíncrono por promedio bajo (`RF-30`, `RF-35`).**
   - Entrar como `marta.ficticia` y registrar o actualizar una nota para que el promedio final quede menor a `7,00` (el guardado no se bloquea por mensajería).
   - `ms-academico` guarda el evento `academico.promedio_bajo` en su outbox y lo publica en RabbitMQ; `ms-notificaciones` lo consume y deja el aviso en estado `PREPARADA` (canal `WHATSAPP_ASISTIDO`) solo para contactos con autorización vigente.
4. **Aviso por falta sin justificar (`RF-31`, `RF-35`).**
   - Registrar una falta sin justificar para el estudiante. Confirmar que el evento `academico.falta_registrada` se procesa de forma asíncrona con la plantilla correspondiente (fecha y materia).
5. **Control de antiduplicados (`RF-34`).**
   - Reenviar el mismo evento del mismo estudiante, materia, motivo y día (o periodo). Mostrar que `clave_antiduplicado` impide crear una segunda fila en el historial.
6. **Historial de notificaciones y enlace seguro (`/avisos`, `RF-33`).**
   - Como `rosa.prueba`, abrir **Avisos y notificaciones**: mostrar las 4 tarjetas KPI, filtrar por canal (`WHATSAPP_ASISTIDO`) y motivo, y destacar que los avisos `PREPARADA` incluyen el enlace seguro `https://wa.me/...` validado por el servidor.
   - Entrar como `diego.inventado`: confirmar que el representante solo ve sus propios avisos (aislamiento por `representante_usuario_id`).
7. **Baja inmediata (`No recibir avisos`, `RF-29`, `RNF-05`).**
   - Como `diego.inventado`, ir a **Consentimiento de avisos**, pulsar **No recibir avisos** y confirmar en el recuadro de doble verificación.
   - Mostrar que el contacto cambia a **Dado de baja** y que cualquier nuevo evento sobre ese contacto queda en `SIN_AUTORIZACION` con el motivo `"El representante se dio de baja"`, sin generar enlace de WhatsApp.

## 3. Lo que no se demuestra todavía

- **Nivel 3 automático (`WHATSAPP_API` de Meta):** el envío directo por WhatsApp Cloud API queda apagado por defecto mientras no existan credenciales de producción/prueba en `infra/.env` o en el ambiente `pruebas`.
- **Nivel 1 (`PUSH` con VAPID):** el registro de suscripciones Web Push en navegador no forma parte de esta entrega.
- **Confirmación manual en backend (`POST /notificaciones/{id}/marcar-enviada-manual`):** la ruta figura en el contrato OpenAPI y en la PWA, pero en `services/ms-notificaciones/app/historial.py` actualmente solo está implementado `GET /notificaciones` (la demostración del envío asistido llega hasta la generación del enlace `https://wa.me/...`).

## 4. Antes de presentar

- Ejecutar las pruebas del servicio de notificaciones (antiduplicados, consentimiento, plantillas, contactos e historial):
  ```powershell
  Set-Location services\ms-notificaciones
  python -m pytest -v tests/test_antiduplicado.py tests/test_consentimiento.py tests/test_plantillas.py tests/test_telefono.py tests/test_contactos.py tests/test_historial.py
  ```
- Ejecutar la prueba de aceptación 3 contra RabbitMQ real (ver [aceptacion_03_aviso_representante.md](../pruebas/aceptacion_03_aviso_representante.md)).
- Ejecutar en `apps/pwa` el `lint`, pruebas unitarias y el recorrido E2E automatizado de esta demostración:
  ```powershell
  Set-Location apps\pwa
  npm run lint
  npx vitest run src/api/consentimientoApi.test.ts src/api/contactosRepresentanteApi.test.ts src/api/historialNotificacionesApi.test.ts src/componentes/PantallaConsentimiento.test.tsx src/componentes/PantallaContactosRepresentante.test.tsx src/componentes/PantallaHistorialNotificaciones.test.tsx src/componentes/PruebaRealAviso.test.tsx
  npx playwright test e2e/demostracion-notificaciones-whatsapp.spec.ts
  ```
- Confirmar que la captura o grabación no exponga `infra/.env`, tokens ni números celulares reales.
