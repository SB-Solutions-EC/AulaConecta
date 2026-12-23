# WhatsApp Cloud API: cuenta de prueba y secretos (T1221-A)

WhatsApp Cloud API es el **nivel 3** de avisos: automático y de pago por mensaje. Queda **apagado por defecto** y solo se activa si el colegio decide pagarlo (solicitud de cambio CR-01, ver [plantillas_whatsapp.md](plantillas_whatsapp.md)). Los niveles 1 y 2 (Web Push y WhatsApp asistido) no necesitan nada de esto.

Esta guía deja lista una **cuenta de prueba**: Meta entrega un número de prueba y permite enviarle mensajes solo a los destinatarios que se registran a mano. Con ella se desarrollan el adaptador y las plantillas sin gastar ni escribirle a un representante real.

## Qué se necesita

| Qué | Quién lo hace |
|---|---|
| Cuenta de [Meta for Developers](https://developers.facebook.com) con verificación en dos pasos | Una persona del equipo (Abner) |
| App de tipo **Business** con el producto **WhatsApp** | La misma persona |
| Un celular propio para recibir los mensajes de prueba | La misma persona |

No se usa ningún número del colegio ni de un representante en esta etapa.

## Paso a paso

1. En Meta for Developers, crea una app de tipo **Business** y agrega el producto **WhatsApp**. Meta crea una cuenta de WhatsApp Business (WABA) de prueba con un **número de prueba**.
2. En **WhatsApp > API Setup** anota el **Phone number ID** y el **WhatsApp Business Account ID**. Son identificadores, no secretos, pero igual no se publican fuera del equipo.
3. En el mismo panel agrega tu celular como **destinatario de prueba** y confirma el código que llega por WhatsApp. Solo los números registrados así reciben mensajes mientras la cuenta es de prueba.
4. El token temporal que muestra API Setup caduca en pocas horas: sirve para el primer mensaje, no para el servicio. Para el servicio crea un **token permanente**:
   1. **Business Settings > Users > System users**: crea un usuario del sistema.
   2. **Assign assets**: la app con *Manage app* y la cuenta de WhatsApp con *Manage WhatsApp Business accounts*, ambas con control total.
   3. **Generate token** con los permisos `business_management`, `whatsapp_business_management` y `whatsapp_business_messaging`.
5. En **App settings > Basic** copia el **App secret**. Servirá para validar la firma `X-Hub-Signature-256` de los webhooks.
6. Prueba el envío con la plantilla `hello_world` que trae la cuenta (no hace falta aprobar nada):

   ```bash
   # El token va en una variable del terminal, no en el comando ni en un archivo
   read -rs TOKEN
   curl -sS -X POST "https://graph.facebook.com/v23.0/<PHONE_NUMBER_ID>/messages" \
     -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
     -d '{"messaging_product":"whatsapp","to":"<TU_CELULAR_CON_CODIGO_DE_PAIS>","type":"template","template":{"name":"hello_world","language":{"code":"en_US"}}}'
   ```

   La respuesta trae `messages[0].id`. Si el celular recibe el mensaje, la cuenta funciona.
7. Guarda los secretos en GitHub (siguiente sección). Las plantillas de AulaConecta se registran y se envían a aprobación de Meta en la tarea siguiente, con los textos de [plantillas_whatsapp.md](plantillas_whatsapp.md).

## Secretos y variables

| Variable | De dónde sale | Secreto |
|---|---|---|
| `WHATSAPP_ACCESS_TOKEN` | Token permanente del usuario del sistema (paso 4) | Sí |
| `WHATSAPP_APP_SECRET` | App settings > Basic (paso 5) | Sí |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | Lo elegimos nosotros; se pega en Meta al configurar el webhook | Sí |
| `WHATSAPP_PHONE_NUMBER_ID` | API Setup (paso 2) | No, pero se guarda con los demás |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | API Setup (paso 2) | No, pero se guarda con los demás |
| `WHATSAPP_API_VERSION` | Opcional; por defecto `v23.0` | No |

**Dónde se guardan**

- **Ambiente de pruebas:** secretos del GitHub Environment `pruebas`. Desde tu equipo, con `gh` autenticado:

  ```bash
  bash infra/despliegue/configurar_ambiente.sh whatsapp
  ```

  Pide cada valor sin mostrarlo y lo envía directo a GitHub: no queda en disco ni en el historial del terminal. El token de verificación lo genera el script y lo muestra una sola vez, porque GitHub no deja leer un secreto después de guardarlo. El despliegue (`cd-pruebas.yml`) los escribe en el `.env` del servidor con permisos 600.
- **Local:** en `infra/.env` (ignorado por git), usando como guía `infra/.env.example`.
- **Nunca** en el código, en un issue, en una captura ni en un log.

**Cómo los usa el servicio.** `ms-notificaciones` los valida al arrancar (`app/whatsapp_config.py`):

| Situación | Resultado |
|---|---|
| Ninguna variable | Nivel 3 apagado; el servicio arranca normal |
| Las cinco obligatorias, bien escritas | Nivel 3 configurado; el log dice `WhatsApp Cloud API: número …1234, API v23.0` |
| Solo algunas, o con formato inválido | El servicio **no arranca** y el error nombra las variables, nunca sus valores |

## Si un secreto se filtra

1. **Token de acceso:** revócalo en Business Settings > System users > Generate token > Revoke, y genera otro.
2. **App secret:** *Reset* en App settings > Basic.
3. **Token de verificación:** vuelve a ejecutar el paso `whatsapp` borrando antes el secreto, y actualiza el webhook en Meta.
4. Actualiza los secretos en GitHub y vuelve a desplegar. Si el valor llegó a un commit, avisa al equipo: hay que limpiar el historial además de rotar.

El CI lo vigila: Gitleaks tiene una regla propia (`whatsapp-secreto-asignado` en [.gitleaks.toml](../../.gitleaks.toml)) que falla si alguien escribe el valor de estas variables en un archivo.

## Evidencia de la tarea

La captura de la configuración **no debe mostrar ningún secreto**. Sirven:

1. API Setup con el número de prueba, su Phone number ID y tu celular como destinatario, con el token tapado.
2. La lista de secretos del environment, solo nombres: `gh secret list --repo SB-Solutions-EC/AulaConecta --env pruebas`.
3. El log de arranque de `ms-notificaciones` con la línea `WhatsApp Cloud API: número …1234, API v23.0`.

La carpeta del sprint en Drive es `Sprint_08/Abner/`.
