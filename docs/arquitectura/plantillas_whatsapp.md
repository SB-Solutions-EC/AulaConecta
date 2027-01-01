# Plantillas de mensajes de WhatsApp (v1)

> **Canales (decisión del 26/10, esquema por niveles).** El mismo texto de estas 4 plantillas se usa en:
> 1. **Notificación push de la PWA**: gratis y automática (canal principal).
> 2. **WhatsApp asistido**: gratis; el docente o la secretaría presiona "Avisar por WhatsApp" y se abre `https://wa.me/<número>?text=<mensaje>` con el texto ya llenado.
> 3. **WhatsApp Cloud API**: automático y de pago por mensaje; queda listo con el número de prueba y se activa solo si el colegio lo paga.
>
> Detalle en [modelo_datos.md](modelo_datos.md) (sección "Canales de aviso") y la solicitud de cambio CR-01 en [docs/requisitos/cambios_requisitos.md](../requisitos/cambios_requisitos.md).

AulaConecta envía **solo cuatro mensajes** por WhatsApp. WhatsApp Cloud API únicamente permite iniciar una conversación con **plantillas aprobadas por Meta**; las variables van como `{{1}}`, `{{2}}`… y ms-notificaciones las llena con los datos del evento. Categoría: **Utilidad** (avisos del servicio, no publicidad). Idioma: español.

| Código | Cuándo se envía | Requisito |
|---|---|---|
| `confirmacion_autorizacion` | Al registrar la autorización del representante | RF-29, RNF-05 |
| `promedio_bajo` | Cuando el promedio del estudiante en una materia baja de 7 | RF-30 |
| `falta_sin_justificar` | Cuando se registra una falta sin justificar | RF-31 |
| `tarea_baja` | Cuando la nota de una tarea queda bajo 7 | RF-30 |

Los atrasos, los avisos de tareas próximas y los comunicados (parte de RF-31 y RF-32) **no se envían por WhatsApp**: se ven en AulaConecta.

Los avisos nombran al docente de la materia para que el representante converse con él en el colegio; **nunca llevan su teléfono**. Se envían desde un único número de la institución. Los envía la secretaría, y el vicerrector (con su cuenta de administrador) puede supervisar o enviar también: una revisión al día. El docente no envía avisos.

## Reglas de contenido (taller de riesgos y RNF-05)

- **Sin notas exactas ni datos de otros estudiantes:** el mensaje dice *qué pasó* y remite a AulaConecta para el detalle. Si el número es equivocado, el daño es mínimo (riesgo R6).
- Solo se envía a contactos con autorización registrada.
- Las tres plantillas tienen el botón **"No recibir avisos"** para darse de baja.
- Mismo motivo, mismo estudiante y mismo periodo → un solo mensaje (antiduplicados, RF-34).

## 1. `confirmacion_autorizacion`

```
🏫 U.E. "Andoas" · AulaConecta

Hola {{1}}, desde ahora recibirá por este medio avisos sobre el rendimiento y la asistencia de {{2}}.

Puede dejar de recibirlos cuando quiera con el botón "No recibir avisos".
```
Botón: `No recibir avisos` (respuesta rápida)
Variables: {{1}} = nombre del representante · {{2}} = nombre del estudiante

## 2. `promedio_bajo`

```
🏫 U.E. "Andoas" · AulaConecta

Hola {{1}}, le informamos que {{2}} tiene un promedio menor a 7 en *{{3}}*.

Le invitamos a acercarse a conversar con {{4}}, a cargo de la materia. Puede revisar el detalle en AulaConecta.
```
Botones: `Ver en AulaConecta` (enlace) · `No recibir avisos` (respuesta rápida)
Variables: {{1}} = representante · {{2}} = estudiante · {{3}} = materia · {{4}} = docente

## 3. `falta_sin_justificar`

```
🏫 U.E. "Andoas" · AulaConecta

Hola {{1}}, le informamos que {{2}} registra una *falta sin justificar* el {{3}} en {{4}}.

Si tiene justificación, puede registrarla en AulaConecta o acercarse a conversar con {{5}}, a cargo de la materia.
```
Botones: `Ver en AulaConecta` (enlace) · `No recibir avisos` (respuesta rápida)
Variables: {{1}} = representante · {{2}} = estudiante · {{3}} = fecha · {{4}} = materia · {{5}} = docente

## 4. `tarea_baja`

```
🏫 U.E. "Andoas" · AulaConecta

Hola {{1}}, le informamos que {{2}} obtuvo una nota menor a 7 en la tarea *{{3}}* de *{{4}}*.

Le invitamos a acercarse a conversar con {{5}}, a cargo de la materia. Puede revisar el detalle en AulaConecta.
```
Botones: `Ver en AulaConecta` (enlace) · `No recibir avisos` (respuesta rápida)
Variables: {{1}} = representante · {{2}} = estudiante · {{3}} = tarea · {{4}} = materia · {{5}} = docente

Se envía un aviso por tarea, cuando su nota queda bajo 7.

## Verificación automática (T1222-A)

Las reglas de las secciones anteriores no dependen de que alguien se acuerde de ellas: las pruebas de [ms-notificaciones](../../services/ms-notificaciones) fallan si se rompen.

| Qué se comprueba | Dónde |
|---|---|
| Cada plantilla usa **solo** las variables de la tabla de arriba (ni una más, ni una menos) y correlativas desde `{{1}}` | `app/plantillas.py`, `tests/test_plantillas.py` |
| El texto fijo no lleva cédula ni teléfono (7 o más dígitos seguidos), correo, notas exactas (`6,5`, `8.25`) ni enlaces con datos en la dirección | Ídem |
| El texto de este documento es idéntico al que la migración deja en `plantilla`, y el nombre en Meta es el código en minúsculas | Ídem |
| El número del representante está en formato E.164 con código de país (`+593 9XXXXXXXX`); en Ecuador solo celulares (`09…`), porque los fijos no tienen WhatsApp | `app/telefono.py`, `tests/test_telefono.py` |
| La base rechaza un número sin código de país aunque alguien escriba el SQL a mano | Restricción `ck_contacto_whatsapp` (migración `0003_contacto_whatsapp_e164`) |

**Número del remitente.** El número de prueba de Meta ya viene verificado (ver [whatsapp_cloud_api.md](whatsapp_cloud_api.md)). Para enviar con el número del colegio hay que registrarlo en la cuenta de WhatsApp Business y verificarlo con el código que llega por SMS o llamada, y verificar el negocio en Meta; eso lo hace una persona del colegio y no se puede automatizar desde el repositorio.

**Número del destinatario.** El sistema solo comprueba que esté bien escrito; que sea de verdad del representante lo confirma el mensaje `confirmacion_autorizacion`, que es el primero que recibe.

## Vista previa

![Vista previa de los tres mensajes](plantillas_whatsapp.png)
