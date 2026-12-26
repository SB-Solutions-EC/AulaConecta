# Informe del sprint 7 — Planificación curricular ERCA, revisión, exportación y calendario

**Fechas:** 09/12/2026 – 18/12/2026 *(corte técnico en `dev`: 26/12/2026)* · **Milestone:** Sprint 7 – Planificación curricular ERCA, revisión, exportación y calendario *(cierre técnico en `dev`)* · **Demostración:** Lista para ejecución (`T1218-M`)

## Meta del sprint

Completar el flujo integral de planificación microcurricular bajo el formato oficial del Ministerio (`RF-09` a `RF-16`, `RNF-09`): plantilla de datos informativos, tabla semanal con actividades ERCA y autoguardado de borrador, flujo de estados y envío a revisión, bandeja de revisión del Administrador/Vicerrectorado con observaciones por campo y aprobación, historial inmutable y documento único, exportación a Word y PDF con verificación de formato oficial y servicio interno Gotenberg, calendario a partir de la planificación para docente y estudiante/representante, y el informe de seguridad del sprint (`SonarQube`, `Trivy` y `OWASP ZAP`).

## Historias y tareas

### Bloques funcionales y requisitos comprometidos

| Requisito / Bloque | Descripción | Responsables | Estado al corte (`26/12`) | Evidencia |
|---|---|---|---|---|
| `RF-09` (Parte 1) | Modelo y plantilla de datos informativos de la planificación y pruebas de validación | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Terminado *(en `dev`)* | [PantallaPlanificacion.tsx](../../apps/pwa/src/componentes/PantallaPlanificacion.tsx), [planificaciones.controller.ts](../../services/ms-academico/src/planificaciones/planificaciones.controller.ts), [planificacion-parte1.spec.ts](../../apps/pwa/e2e/planificacion-parte1.spec.ts) |
| `RF-09` (Parte 2) | Tabla semanal con actividades ERCA, autoguardado de borrador y pruebas XSS | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Terminado *(en `dev`)* | [TablaSemanasErca.tsx](../../apps/pwa/src/componentes/TablaSemanasErca.tsx), [TablaSemanasErca.xss.test.tsx](../../apps/pwa/src/componentes/TablaSemanasErca.xss.test.tsx), [planificacion-parte2.spec.ts](../../apps/pwa/e2e/planificacion-parte2.spec.ts) |
| `RF-10`, `RF-11` | Estados de la planificación, transiciones protegidas y envío a revisión | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Terminado *(en `dev`)* | [FlujoEstadosPlanificacion.tsx](../../apps/pwa/src/componentes/FlujoEstadosPlanificacion.tsx), [planificaciones.service.ts](../../services/ms-academico/src/planificaciones/planificaciones.service.ts), [planificacion-estados.spec.ts](../../apps/pwa/e2e/planificacion-estados.spec.ts) |
| `RF-12`, `RF-13` | Revisión del Administrador con bandeja, observaciones por campo y devolución/aprobación | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Terminado *(en `dev`)* | [BandejaRevisionPlanificaciones.tsx](../../apps/pwa/src/componentes/BandejaRevisionPlanificaciones.tsx), [bandeja-revision.spec.ts](../../apps/pwa/e2e/bandeja-revision.spec.ts) |
| `RF-14`, `RNF-09` | Historial inmutable en PostgreSQL, observaciones resaltadas y documento único | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Terminado *(en `dev`)* | [PanelHistorialPlanificacion.tsx](../../apps/pwa/src/componentes/PanelHistorialPlanificacion.tsx), [auditoria.controller.ts](../../services/ms-academico/src/planificaciones/auditoria.controller.ts), [auditoria-planificaciones.bd.spec.ts](../../services/ms-academico/test/base-datos/auditoria-planificaciones.bd.spec.ts) |
| `RF-15` | Exportación a Word y PDF con formato oficial, servicio Gotenberg interno y verificación de criterios | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Parcial *(PWA y Gotenberg listos en `dev`; falta generador oficial Word/PDF en `ms-academico`, `T1216-M`)* | [PanelExportacionPlanificacion.tsx](../../apps/pwa/src/componentes/PanelExportacionPlanificacion.tsx), [planificacion-exportacion.spec.ts](../../apps/pwa/e2e/planificacion-exportacion.spec.ts), [docker-compose.yml](../../infra/docker-compose.yml) |
| `RF-16` | Calendario a partir de la planificación (acceso por rol, reporte CI y vista docente/estudiante) | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Parcial *(PWA docente/estudiante y pruebas de acceso por rol en `dev`; falta generador de calendario en `ms-academico`, `T1217-M`)* | [VistaCalendarioPlanificacion.tsx](../../apps/pwa/src/componentes/VistaCalendarioPlanificacion.tsx), [calendarioPlanificacion.ts](../../apps/pwa/src/utilidades/calendarioPlanificacion.ts), [calendario-roles.spec.ts](../../apps/pwa/e2e/calendario-roles.spec.ts), [resumen_calendario_roles.js](../../.github/scripts/resumen_calendario_roles.js) |
| Cierre Sprint 7 | Informe de seguridad (`SonarQube`, `Trivy`, `OWASP ZAP`), demostración e informe de sprint | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Parcial *(informes `T1218-A` y `T1218-C` terminados; demostración formal `T1218-M` lista para ejecución)* | [sprint07.md](../seguridad/sprint07.md), [sprint07.md](sprint07.md) |

### Tareas ejecutadas y pendientes en el sprint (`T1209` – `T1218`)

| Código | Fecha ref. | Actividad / Subactividad | Responsable | Estado al corte (`26/12`) | Evidencia |
|---|---|---|---|---|---|
| `T1209-A` | 09/12 | Pruebas de validación de límites de la planificación (`RF-09`) | Abner (`@adarboleda`) | Terminado *(PR #288)* | Commit `9f7ee4e` / `64d42af` |
| `T1209-C` | 09/12 | Formulario de planificación (parte 1): datos informativos y plantilla | Christian (`@cmbonifaz`) | Terminado *(en `dev`)* | Commit `2f49549` / `067acf5`, [PantallaPlanificacion.tsx](../../apps/pwa/src/componentes/PantallaPlanificacion.tsx) |
| `T1209-M` | 09/12 | Modelo y endpoints base de planificación en `ms-academico` | Marcelo (`@cmacuna7`) | Terminado *(PR #297)* | Commit `fc26024` / `5c9ed7c`, [planificaciones.controller.ts](../../services/ms-academico/src/planificaciones/planificaciones.controller.ts) |
| `T1210-A` | 10/12 | Pruebas XSS en campos ERCA de la planificación (`RF-09`) | Abner (`@adarboleda`) | Terminado *(PR #289)* | Commits `56e5a94` / `501157d` / `85c4057`, [TablaSemanasErca.xss.test.tsx](../../apps/pwa/src/componentes/TablaSemanasErca.xss.test.tsx) |
| `T1210-C` | 10/12 | Formulario de planificación (parte 2): tabla semanal ERCA y autoguardado de borrador | Christian (`@cmbonifaz`) | Terminado *(en `dev`)* | Commit `910d62f` / `2ff704f`, [TablaSemanasErca.tsx](../../apps/pwa/src/componentes/TablaSemanasErca.tsx) |
| `T1210-M` | 10/12 | Semanas ERCA y persistencia en `ms-academico` | Marcelo (`@cmacuna7`) | Terminado *(PR #297)* | Commit `fc26024` / `5c9ed7c`, [planificaciones.service.ts](../../services/ms-academico/src/planificaciones/planificaciones.service.ts) |
| `T1211-A` | 11/12 | Pruebas de guardas y transiciones de estado de planificación (`RF-10`, `RF-11`) | Abner (`@adarboleda`) | Terminado *(PR #290)* | Commits `b6155e6` / `4f13cfc` / `79291db` |
| `T1211-C` | 11/12 | Flujo de estados y envío a revisión en la interfaz | Christian (`@cmbonifaz`) | Terminado *(en `dev`)* | Commit `1b0e5d2` / `75f0686`, [FlujoEstadosPlanificacion.tsx](../../apps/pwa/src/componentes/FlujoEstadosPlanificacion.tsx) |
| `T1211-M` | 11/12 | Estados y transiciones de revisión en `ms-academico` | Marcelo (`@cmacuna7`) | Terminado *(PR #297)* | Commit `fc26024` / `5c9ed7c`, [planificaciones.service.ts](../../services/ms-academico/src/planificaciones/planificaciones.service.ts) |
| `T1214-A` | 14/12 | Pruebas del flujo de revisión y devolución por el Administrador (`RF-12`, `RF-13`) | Abner (`@adarboleda`) | Terminado *(PR #291)* | Commit `88e27b4` / `54db0cb` |
| `T1214-C` | 14/12 | Bandeja de revisión y resaltado del campo observado | Christian (`@cmbonifaz`) | Terminado *(en `dev`, Sonar `S3923` resuelto en `6d17c5a`)* | Commits `59fe573` / `453a0f9` / `6d17c5a`, [BandejaRevisionPlanificaciones.tsx](../../apps/pwa/src/componentes/BandejaRevisionPlanificaciones.tsx) |
| `T1214-M` | 14/12 | Revisión, observaciones por campo y aprobación en `ms-academico` | Marcelo (`@cmacuna7`) | Terminado *(PR #297)* | Commit `fc26024` / `5c9ed7c`, [planificaciones.controller.ts](../../services/ms-academico/src/planificaciones/planificaciones.controller.ts) |
| `T1215-A` | 15/12 | Auditoría inmutable de planificaciones en PostgreSQL (`RF-14`, `RNF-09`) | Abner (`@adarboleda`) | Terminado *(PR #292)* | Commit `f954321` / `bf7fc11`, [auditoria-planificaciones.bd.spec.ts](../../services/ms-academico/test/base-datos/auditoria-planificaciones.bd.spec.ts) |
| `T1215-C` | 15/12 | Observaciones resaltadas e historial en la interfaz | Christian (`@cmbonifaz`) | Terminado *(en `dev`)* | Commit `43d3e94` / `481f659`, [PanelHistorialPlanificacion.tsx](../../apps/pwa/src/componentes/PanelHistorialPlanificacion.tsx) |
| `T1215-M` | 15/12 | Historial y documento único de planificación en `ms-academico` | Marcelo (`@cmacuna7`) | Terminado *(PR #297)* | Commit `fc26024` / `5c9ed7c`, [auditoria.controller.ts](../../services/ms-academico/src/planificaciones/auditoria.controller.ts) |
| `T1216-A` | 16/12 | Servicio interno Gotenberg para conversión a PDF (`RF-15`) | Abner (`@adarboleda`) | Terminado *(PR #293)* | Commit `0e8ef25` / `a0a7bd3`, [docker-compose.yml](../../infra/docker-compose.yml) |
| `T1216-C` | 16/12 | Botones de exportación Word/PDF y verificación del formato oficial | Christian (`@cmbonifaz`) | Terminado *(en `dev`)* | Commit `5215445` / `e8b1d35`, [PanelExportacionPlanificacion.tsx](../../apps/pwa/src/componentes/PanelExportacionPlanificacion.tsx) |
| `T1216-M` | 16/12 | Exportación oficial Word/PDF en `ms-academico` | Marcelo (`@cmacuna7`) | Pendiente | — |
| `T1217-A` | 17/12 | Pruebas de acceso al calendario por rol (`RF-16`) y reporte en el CI | Abner (`@adarboleda`) | Terminado *(PR #294 y PR #303)* | Commits `772c361` / `8e65088`, `971969a` / `21eb5af`, [resumen_calendario_roles.js](../../.github/scripts/resumen_calendario_roles.js) |
| `T1217-C` | 17/12 | Vista de calendario del docente y del estudiante (agenda y mensual) | Christian (`@cmbonifaz`) | Terminado *(en `dev`)* | Commit `8391ccb` / `26cd977`, [VistaCalendarioPlanificacion.tsx](../../apps/pwa/src/componentes/VistaCalendarioPlanificacion.tsx) |
| `T1217-M` | 17/12 | Generador de calendario a partir de la planificación en `ms-academico` | Marcelo (`@cmacuna7`) | Pendiente | — |
| `T1218-A` | 18/12 | Informe de seguridad del sprint 7 (`SonarQube`, `Trivy` y `OWASP ZAP`) | Abner (`@adarboleda`) | Terminado *(PR #306)* | Commit `bf547eb` / `df9d361`, [docs/seguridad/sprint07.md](../seguridad/sprint07.md) |
| `T1218-C` | 18/12 | Informe del sprint 7 y demostración de la planificación | Christian (`@cmbonifaz`) | Terminado *(en entrega)* | [sprint07.md](sprint07.md) |
| `T1218-M` | 18/12 | Demostración integral de la planificación | Marcelo (`@cmacuna7`) | Pendiente | — |

> **Cierre de deuda técnica y avances paralelos integrados en `dev` durante esta ventana:** además del Sprint 7, se fusionaron tareas pendientes de sprints previos — `T1112-M` (importador de nóminas, `PR #284`), `T1110-M` (CRUD de personas, paginación y ESLint en `ms-academico`, `PR #285`), `T1207-A` (límites de acceso del representante, `PR #286`), `T1119-M` (endpoints de tareas con fecha de entrega, `PR #295`), `T1120-M` y `T1202-M` (`PR #297`, notas/retroalimentación de tareas y `GET /alertas`), `T1204-M` (`PR #298`, rediseño y flujo real de la PWA), `T1126-M` (`PR #300`, validaciones de libreta), `PR #301` (tareas del estudiante por materia, trimestre y tipo) y `PR #317` (stack local completo con datos de prueba y gateway sano) — junto con correcciones de CI/seguridad (`PR #296`, `PR #299`, `PR #302`, `PR #305`, `PR #311` y `PR #312` para SonarQube Cloud) y adelantos de Sprints 8–9 (`PR #304`, `PR #308`–`#310`, `PR #313`–`#315`).

## Demostración

La demostración formal de cierre (`T1218-M`) queda **lista para ejecutarse** sobre el stack local unificado con datos de prueba (`PR #317`), con la salvedad de que la generación real de archivos Word/PDF en backend (`T1216-M`) y el generador automático de calendario desde backend (`T1217-M`) permanecen pendientes.

### Guion y entregables verificables en `dev` (`26/12/2026`)

1. **Elaboración docente de la planificación (`RF-09`):**
   - Plantilla oficial de datos informativos (unidad didáctica, trimestre, fechas, objetivo de aprendizaje, ejes transversales, estándar ministerial y adaptaciones DUA).
   - Tabla semanal con actividades ERCA (`Experiencia`, `Reflexión`, `Conceptualización`, `Aplicación`, recursos e indicadores) y autoguardado automático de borrador.
2. **Flujo de estados y envío a revisión (`RF-10`, `RF-11`):**
   - Transiciones protegidas (`BORRADOR` → `EN_REVISION` → `CON_OBSERVACIONES` / `APROBADA`), bloqueo de edición cuando no es editable y validaciones previas antes del envío.
3. **Bandeja de revisión del Administrador/Vicerrectorado (`RF-12`, `RF-13`):**
   - Revisión de planificaciones enviadas, creación de observaciones por campo, devolución al docente, resaltado visual de cada campo observado y aprobación final.
4. **Historial inmutable y documento único (`RF-14`, `RNF-09`):**
   - Snapshot auditable en PostgreSQL (`auditoria-planificaciones.bd.spec.ts` verifica rechazo de `UPDATE`, `DELETE` y `TRUNCATE`), consulta del historial de versiones y resolución de observaciones en la PWA.
5. **Verificación de formato oficial y exportación (`RF-15`):**
   - Checklist de 5 criterios ministeriales, botones Word (`docx`) y PDF (`pdf`) habilitados únicamente cuando la planificación está `APROBADA` y servicio interno Gotenberg disponible en `infra/docker-compose.yml`.
6. **Vista de calendario docente y estudiante (`RF-16`):**
   - Conmutador `Planificaciones` / `Vista de calendario` para el docente (con filtro `Solo aprobadas`, vistas `Agenda` y `Mensual`, filtros por materia/tipo y detalle ERCA).
   - Calendario interactivo integrado en `Mi tablero` para estudiante y representante, manteniendo intacta la matriz de acceso por rol verificada por `T1217-A` (`rutasProtegidas.test.tsx`, `calendario-roles.spec.ts` y `resumen_calendario_roles.js`).

## Seguridad, auditoría y calidad del Sprint 7 (`T1218-A`)

Resumen consolidado del informe [docs/seguridad/sprint07.md](../seguridad/sprint07.md) y su evolución posterior en `dev`:

| Control | Resultado en `dc1d5cc` (CI) | Evolución al corte (`26/12`) | Evidencia / Hallazgo |
|---|---|---|---|
| **SonarQube (Quality Gate)** | `PASSED` (4 componentes; 30 Java + 268 TS/JS + 18 Python + 5 Docker) | Migrado a **SonarQube Cloud** en runner de GitHub (`PR #312`) para eliminar la dependencia del runner propio (`H-04` resuelto) | [docs/seguridad/sprint07.md](../seguridad/sprint07.md) |
| **Trivy (imágenes Docker)** | 0 vulnerabilidades `HIGH`/`CRITICAL` corregibles en las 4 imágenes; SBOM CycloneDX generado | Advisories posteriores `CVE-2026-118028` y `CVE-2026-59414` en `ms-identidad` (`H-01`) corregidos en `PR #305` (Spring Boot `4.1.3` + Tomcat `11.0.30`) | `PR #305`, [docs/seguridad/sprint07.md](../seguridad/sprint07.md) |
| **Dependency-Check (`ms-identidad`)** | `BUILD SUCCESS` (91 dependencias, 44 únicas, 0 vulnerables CVSS ≥ 7) | Se mantiene en verde | [docs/seguridad/sprint07.md](../seguridad/sprint07.md) |
| **`npm audit` (`ms-academico` y PWA)** | 0 vulnerabilidades | 5 `high` posteriores (`es-toolkit`, `mysql2`, `H-02`) resueltas en `PR #305` | `PR #305`, [docs/seguridad/sprint07.md](../seguridad/sprint07.md) |
| **`pip-audit` (`ms-notificaciones`)** | 0 vulnerabilidades conocidas | Se mantiene en verde | [docs/seguridad/sprint07.md](../seguridad/sprint07.md) |
| **Gitleaks** | 145 commits analizados, `0` leaks | Se mantiene en verde | [docs/seguridad/sprint07.md](../seguridad/sprint07.md) |
| **Auditoría inmutable (`RNF-09`)** | Integrada en `ms-academico` (`T1215-A`) | Pruebas de BD verifican snapshots y bloqueo de `UPDATE`/`DELETE`/`TRUNCATE` | [auditoria-planificaciones.bd.spec.ts](../../services/ms-academico/test/base-datos/auditoria-planificaciones.bd.spec.ts) |
| **OWASP ZAP Baseline (`2.17.1`, local)** | Primera ejecución pasiva sobre gateway y PWA sin sesión | **0 altas · 1 media (`CSP`, `H-05`) · 5 bajas (`Permissions-Policy`, `COOP`, `CORP`, `COEP`, `Server: nginx`, `H-06`–`H-08`) · 4 informativas** | Acciones `A-3`–`A-5` para Sprint 8 |

## Indicadores

| ID | Dimensión | Indicador | Meta | Resultado al corte (`26/12`) | Fuente / Evidencia |
|---|---|---|---|---|---|
| **I-01** | Avance | Cumplimiento del sprint (`tareas completadas ÷ planificadas × 100`) | ≥ 85 % | **87,5 %** en `dev` (`21/24` tareas incluyendo `T1218-C`: `8/8` QA/Infra `@adarboleda`, `8/8` PWA `@cmbonifaz`, `5/8` backend/demo `@cmacuna7`) | [Planificacion_v2.xlsx](../planificacion/Planificacion_v2.xlsx) e historial de `dev` |
| **I-02** | Avance | Avance acumulado del alcance en `dev` | 100 % al 15/01 | **Sprint 7 al 87,5 % en `dev`** *(cierre adicional de deuda técnica de Sprints 4–6: `T1110-M`, `T1112-M`, `T1119-M`, `T1120-M`, `T1126-M`, `T1202-M`, `T1204-M`, `T1207-A` y stack local `PR #317`)* | Historial de `dev` |
| **I-03** | Calidad | Defectos detectados abiertos al cierre | Tendencia a la baja; 0 críticos | **0 defectos críticos abiertos** *(corregidos Sonar `S3923` en `6d17c5a`, `S7773` en `PR #296`, pipeline `PR #302` y vulnerabilidades `H-01`/`H-02` en `PR #305`)* | SonarQube, CI y suites locales |
| **I-04** | Calidad | Cobertura de pruebas y Quality Gate | ≥ 60 % en código nuevo | **`ms-identidad` `96,60 %` · `ms-academico` `95,01 %` · `ms-notificaciones` `91 %` · `calculo-notas` `100 %` · PWA `91,98 %`** en `dc1d5cc`; módulo calendario/planificación al `26/12`: `34/34` pruebas en verde (`88,53 %–98,96 %`) | [docs/seguridad/sprint07.md](../seguridad/sprint07.md) y `vitest run --coverage` |
| **I-05** | Exactitud | Exactitud de cálculos contra hojas oficiales | 100 % | **100 %** *(se mantienen sin regresiones las suites de `packages/calculo-notas`)* | [packages/calculo-notas/test/](../../packages/calculo-notas/test) |
| **I-06** | Retrabajo | Historias reabiertas | ≤ 10 % | **0 %** en historias funcionales | Historial de PRs `#284`–`#317` |
| **I-08** | Plazos | Entregas puntuales (`sprints cerrados en fecha ÷ sprints × 100`) | 100 % | **42,9 %** acumulado (`3/7` sprints cerrados estrictamente en fecha límite; el corte técnico de `dev` del Sprint 7 se consolidó el `26/12` frente al `18/12`) | [Planificacion_v2.xlsx](../planificacion/Planificacion_v2.xlsx) |
| **I-09** | Seguridad | Controles y vulnerabilidades críticas/altas | 0 antes de unir a `test` o `main` | **0 críticas/altas abiertas tras `PR #305`**; `1` alerta media en ZAP (`CSP`, `H-05`) planificada para remediación en Sprint 8 | [docs/seguridad/sprint07.md](../seguridad/sprint07.md) |
| **I-11** | Proceso | Flujo de integración de ramas `feature/* → dev` | ≥ 80 % | **100 %** (`7/7` ramas PWA `T1209-C`–`T1217-C` + `T1218-C`, `8/8` PRs QA `#288`–`#294`, `#303`, `#306` y PRs de backend `#297`/`#298`) | Ramas `feature/*` y PRs en `dev` |

### Análisis de los indicadores del Sprint 7

- **I-01 e I-08 (Cumplimiento — `87,5 %` vs `≥ 85 %`):** A diferencia de los Sprints 5 y 6, en el Sprint 7 se superó la meta de cumplimiento funcional en `dev` gracias a la integración de los endpoints de planificación en `ms-academico` (`PR #297`: `T1209-M`–`T1215-M`), las 8 entregas de QA/seguridad y las 8 de la PWA. Quedan pendientes únicamente `T1216-M` (exportación oficial en backend), `T1217-M` (generador de calendario en backend) y el acta de demostración (`T1218-M`).
- **I-03, I-04 e I-09 (Calidad y seguridad):** Todos los servicios superaron ampliamente el umbral de cobertura del `60 %` (entre `91 %` y `100 %`). Además, la migración a **SonarQube Cloud (`PR #312`)**, la remediación de `H-01`/`H-02` (`PR #305`) y la primera ejecución pasiva de **OWASP ZAP** brindan visibilidad objetiva sobre cabeceras HTTP pendientes (`CSP`, `Permissions-Policy`, `COOP`, `CORP`) antes de promover a `test` y `main`.
- **Nota de entorno local PWA:** al corte del `26/12/2026`, la verificación focalizada de planificación/calendario/rutas en `apps/pwa` pasó **`34/34`** (`tsc --noEmit` y `vite build` en verde). Tres pruebas previas de `dev` vinculadas a `PR #314` (`App.test.tsx`, `borrarDatosLocales.test.ts`, `borradoAlCerrarSesion.test.tsx`) arrojaron aviso de `localStorage` bajo Node `v26.13.1` local (`--localstorage-file`), fuera del alcance de `T1218-C`.

## Retrospectiva (PDCA: Actuar)

- **Qué funcionó:**
  - Integrar backend (`PR #297`, `PR #298`), PWA (`T1209-C`–`T1217-C`) y pruebas de seguridad/auditoría (`T1209-A`–`T1218-A`) elevó el cumplimiento del sprint del `57,1 %` (Sprint 6) al **`87,5 %`**.
  - Migrar el análisis estático a **SonarQube Cloud (`PR #312`)** eliminó el bloqueo por el runner local apagado.
  - Consolidar el stack local completo con datos de prueba (`PR #317`) y el rediseño de la PWA dejó una base lista para demostración realista de punta a punta.
  - La primera corrida pasiva de **OWASP ZAP** identificó temprano la ausencia de `Content-Security-Policy` y cabeceras de endurecimiento en Traefik/Nginx.
- **Qué mejorar:**
  - Cerrar las dos piezas finales de backend del Sprint 7 (`T1216-M` exportación Word/PDF y `T1217-M` generador de calendario) para retirar los datos de respaldo en las pantallas correspondientes.
  - Reducir el desfase de fechas límite (`I-08`: `42,9 %` acumulado) manteniendo más corta la ventana entre el merge a `dev`, la promoción `dev → test` y la demostración.
  - Estandarizar la versión de Node.js en entornos locales (aligned con CI: Node 22/24) para evitar incompatibilidades de `localStorage` en pruebas unitarias de la PWA.
- **Acciones de mejora para el Sprint 8:**
  1. Completar `T1216-M` y `T1217-M`, ejecutar la demostración formal (`T1218-M`) y promover `dev → test` con CI completo en verde en SonarQube Cloud.
  2. Aplicar las cabeceras de seguridad propuestas en [docs/seguridad/sprint07.md](../seguridad/sprint07.md) (`CSP` en modo solo reporte primero, `Permissions-Policy`, `COOP`, `CORP` y `server_tokens off`) y añadir un job `zap-baseline` informativo en `ci.yml`.
  3. Ejecutar ZAP autenticado por rol sobre `test` y avanzar con la integración final de notificaciones WhatsApp/DLQ (`RF-30`–`RF-36`) y sincronización offline cifrada (`RNF-01`).
