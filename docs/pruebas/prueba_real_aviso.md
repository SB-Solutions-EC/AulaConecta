# Prueba real de aviso con el número de prueba (`T1228-C`)

**Requisitos:** `RF-30` (aviso por promedio bajo), `RF-31` (aviso por falta sin justificar), `RF-35` (procesamiento asíncrono sin bloquear al docente), `RF-29` / `RNF-05` (consentimiento y privacidad) · **Trazabilidad:** complementa [aceptacion_03_aviso_representante.md](aceptacion_03_aviso_representante.md) (`T1228-A`) y [whatsapp_cloud_api.md](../arquitectura/whatsapp_cloud_api.md) (`T1221-A`).

## 1. Alcance y estado

| Componente | Verificación | Estado |
|---|---|---|
| Registro y normalización E.164 del número de prueba (`09…` → `+5939…`) | [PruebaRealAviso.test.tsx](../../apps/pwa/src/componentes/PruebaRealAviso.test.tsx) y [prueba-real-aviso.spec.ts](../../apps/pwa/e2e/prueba-real-aviso.spec.ts) | Automatizado |
| Plantillas `PROMEDIO_BAJO` (`RF-30`) y `FALTA_SIN_JUSTIFICAR` (`RF-31`) sin notas exactas ni datos sensibles (`RNF-05`) | Mismas pruebas y [plantillas.py](../../services/ms-notificaciones/app/plantillas.py) | Automatizado |
| Consentimiento expreso y baja inmediata (`No recibir avisos`, `RF-29`) | Mismas pruebas y [consentimiento.py](../../services/ms-notificaciones/app/consentimiento.py) | Automatizado |
| Procesamiento de evento en RabbitMQ y antiduplicado (`RF-34`, `RF-35`) | [test_aceptacion_3_aviso_representante.py](../../services/ms-notificaciones/tests/test_aceptacion_3_aviso_representante.py) (`T1228-A`) | Automatizado (`3/3` en `25/12/2026`) |
| Envío real externo hacia WhatsApp Cloud API (Meta) | Procedimiento manual de la sección 2 | **Pendiente de credenciales locales/ambiente `pruebas`** (no se guardan tokens en el repositorio) |

## 2. Procedimiento reproducible para el envío real al número de prueba

Los tokens y el celular real **nunca** se escriben en archivos versionados ni en el historial del terminal.

1. Verificar que el número propio esté registrado como **destinatario de prueba** en *Meta for Developers → WhatsApp → API Setup* (guía en [whatsapp_cloud_api.md](../arquitectura/whatsapp_cloud_api.md)).
2. Cargar los valores únicamente en variables de sesión del terminal:
   ```powershell
   $env:WHATSAPP_ACCESS_TOKEN = Read-Host "Token temporal o permanente de Meta" -MaskInput
   $env:WHATSAPP_PHONE_NUMBER_ID = Read-Host "Phone Number ID"
   $env:WHATSAPP_NUMERO_PRUEBA = Read-Host "Número de prueba en formato E.164"
   ```
3. Disparar el mensaje de verificación con la plantilla aprobada `hello_world`:
   ```powershell
   $body = @{
     messaging_product = "whatsapp"
     to = $env:WHATSAPP_NUMERO_PRUEBA
     type = "template"
     template = @{ name = "hello_world"; language = @{ code = "en_US" } }
   } | ConvertTo-Json -Depth 4
   Invoke-RestMethod -Method Post `
     -Uri "https://graph.facebook.com/v23.0/$($env:WHATSAPP_PHONE_NUMBER_ID)/messages" `
     -Headers @{ Authorization = "Bearer $($env:WHATSAPP_ACCESS_TOKEN)" } `
     -ContentType "application/json" -Body $body
   ```
4. Registrar como evidencia (sin exponer tokens ni número completo):
   - Código HTTP `200` y presencia de `messages[0].id`.
   - Captura en el dispositivo de prueba con la recepción del aviso (tapando el número salvo últimos 4 dígitos `…XXXX`).
   - Limpiar variables al terminar:
     ```powershell
     Remove-Item Env:WHATSAPP_ACCESS_TOKEN, Env:WHATSAPP_PHONE_NUMBER_ID, Env:WHATSAPP_NUMERO_PRUEBA -ErrorAction SilentlyContinue
     ```

## 3. Matriz de verificación de eventos y privacidad

| Caso | Evento / Acción | Resultado esperado |
|---|---|---|
| `RF-30` | `academico.promedio_bajo` (promedio `< 7,00`) | Se prepara aviso `PROMEDIO_BAJO` solo para contactos `AUTORIZADO` del estudiante; sin nota numérica exacta |
| `RF-31` | `academico.falta_registrada` | Se prepara aviso `FALTA_SIN_JUSTIFICAR` con fecha y materia; sin datos de otros estudiantes |
| `RF-34` | Entrega repetida del mismo evento o periodo | Un solo aviso por contacto, motivo, canal y periodo |
| `RF-35` | Publicación asíncrona mediante RabbitMQ | No bloquea la operación del docente |
| `RF-29` / `RNF-05` | Clic en **No recibir avisos** y confirmación | El contacto cambia a `BAJA` y ningún nuevo aviso se prepara o envía |

## 4. Evidencia automatizada ejecutada en `feature/T1228-C-prueba-real-aviso`

- `apps/pwa/src/componentes/PruebaRealAviso.test.tsx` (Vitest): valida el flujo de alta con número ficticio armado por partes, verificación de `PROMEDIO_BAJO` y `FALTA_SIN_JUSTIFICAR` (`Sin datos sensibles`) y baja confirmada (`AUTORIZADO → BAJA`).
- `apps/pwa/e2e/prueba-real-aviso.spec.ts` (Playwright): mismo flujo extremo a extremo en navegador entre `/contactos` y `/consentimiento`.
- `npm run lint` (`tsc --noEmit`) y `npm run build` (`vite build`) sin errores.
