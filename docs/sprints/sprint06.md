# Informe del sprint 6 — Reportes, tableros, caché, monitoreo y vista del representante

**Fechas:** 30/11/2026 – 08/12/2026 *(corte técnico en `dev`: 14/12/2026)* · **Milestone:** Sprint 6 – Reportes, tableros, caché, monitoreo y vista del representante *(abierto al corte)* · **Demostración:** Pendiente (`T1208-M`)

## Meta del sprint

Construir las pantallas y servicios de reportería institucional y docente — hoja de estándares `DA`/`AA`/`PA`/`NA` (`RF-23`), valoración de logros (`RF-24`) y Tablero del Administrador con gráficos (`RF-25`) — junto con la caché en Redis y monitoreo mediante Prometheus + Grafana (`T1202-A`), la exportación segura e importación masiva de calificaciones en Excel (`.xlsx`, `RF-26` y `RF-27`), el tablero con horario semanal, calendario y alerta `< 7,00` del estudiante (`RF-28`, `RF-37`) validado bajo carga de 500 usuarios virtuales en k6 (`T1204-A`, `RNF-06`), y la vista completa del representante (`RF-38`).

## Historias y tareas

### Bloques funcionales y requisitos comprometidos

| Requisito / Bloque | Descripción | Responsables | Estado al corte (`14/12`) | Evidencia |
|---|---|---|---|---|
| `RF-23` | Hoja de estándares `DA`/`AA`/`PA`/`NA` y control de acceso por rol en reportes | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Parcial *(pantalla PWA, E2E y suite `verificar-reportes.ts` listas; falta servicio SQL agregado en `ms-academico`)* | [PantallaEstandares.tsx](../../apps/pwa/src/componentes/PantallaEstandares.tsx), [verificar-reportes.ts](../../services/ms-academico/test/seguridad/verificar-reportes.ts) |
| `RF-24` | Valoración de logros por asignatura, refuerzo y promedio del curso | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Parcial *(pantalla PWA, E2E y pruebas contra oráculo oficial en `valoracion.test.ts` listas; falta servicio en `ms-academico`)* | [PantallaValoracionLogros.tsx](../../apps/pwa/src/componentes/PantallaValoracionLogros.tsx), [valoracion.test.ts](../../packages/calculo-notas/test/valoracion.test.ts), [verificar-valoracion.ts](../../services/ms-academico/test/seguridad/verificar-valoracion.ts) |
| `RF-25` + Caché/Monitoreo | Tablero del Administrador con gráficos SVG, caché Redis y Prometheus + Grafana | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Parcial *(tablero PWA con 3 gráficos SVG, servicio Redis `CacheTableroService` y paneles Grafana integrados; falta API SQL del tablero)* | [PantallaTableroAdministrador.tsx](../../apps/pwa/src/componentes/PantallaTableroAdministrador.tsx), [cache-tablero.service.ts](../../services/ms-academico/src/cache/cache-tablero.service.ts), [aulaconecta.json](../../infra/monitoreo/grafana/dashboards/aulaconecta.json) |
| `RF-26`, `RF-27` | Exportación segura e importación masiva de calificaciones en Excel (`.xlsx`) con vista previa | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Parcial *(importador PWA con vista previa + exportación, escritor `libro-seguro.ts` y 90 pruebas OWASP listos; falta endpoint oficial de exportación)* | [PantallaImportadorCalificaciones.tsx](../../apps/pwa/src/componentes/PantallaImportadorCalificaciones.tsx), [libro-seguro.spec.ts](../../services/ms-academico/src/exportacion/libro-seguro.spec.ts), [verificar-exportacion.ts](../../services/ms-academico/test/seguridad/verificar-exportacion.ts) |
| `RF-28`, `RF-37` + `k6` | Tablero, alerta `< 7,00`, horario semanal, calendario y carga de 500 VUs con k6 | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Parcial *(pantalla PWA, E2E y script k6 `tablero-estudiante.js` integrados; falta API `/reportes/mi-tablero`)* | [PantallaTableroEstudiante.tsx](../../apps/pwa/src/componentes/PantallaTableroEstudiante.tsx), [tablero-estudiante.js](../../tests/carga/tablero-estudiante.js) |
| `RF-38` | Vista completa del representante (notas, asistencia, alertas y calendario de representados) | `@cmbonifaz`, `@adarboleda`, `@cmacuna7` | Parcial *(pantalla PWA, cliente compuesto y E2E terminados; faltan suite 403 y endpoints de varios representados en `ms-academico`)* | [PantallaVistaRepresentante.tsx](../../apps/pwa/src/componentes/PantallaVistaRepresentante.tsx), [representanteApi.ts](../../apps/pwa/src/api/representanteApi.ts), [vista-representante.spec.ts](../../apps/pwa/e2e/vista-representante.spec.ts) |
| Cierre Sprint 6 | Demostración de reportes, PR `dev → test` e informe de sprint | `@cmacuna7`, `@adarboleda`, `@cmbonifaz` | Parcial *(informe en entrega; demostración y promoción a `test` pendientes)* | [sprint06.md](sprint06.md) |

### Tareas ejecutadas y pendientes en el sprint (`T1130` – `T1208`)

| Código | Fecha ref. | Actividad / Subactividad | Responsable | Estado al corte (`14/12`) | Evidencia |
|---|---|---|---|---|---|
| `T1130-A` | 30/11 | Pruebas de acceso a reportes por rol (`RF-23` a `RF-25`, `RF-28`) | Abner (`@adarboleda`) | Terminado *(PR #277)* | Commit `1a932e0`, [verificar-reportes.ts](../../services/ms-academico/test/seguridad/verificar-reportes.ts) |
| `T1130-C` | 30/11 | Pantalla de la hoja de estándares `DA`/`AA`/`PA`/`NA` | Christian (`@cmbonifaz`) | Terminado *(en `dev`)* | Commit `2c7c191`, [PantallaEstandares.tsx](../../apps/pwa/src/componentes/PantallaEstandares.tsx) |
| `T1130-M` | 30/11 | Servicio de estándares con consultas SQL agregadas | Marcelo (`@cmacuna7`) | Pendiente | — |
| `T1201-A` | 01/12 | Pruebas de valoración de logros contra el reporte oficial (`RF-24`) y parches Trivy/`npm audit` | Abner (`@adarboleda`) | Terminado *(PR #278)* | Commits `9cd49fd` / `66d1d19`, [valoracion.test.ts](../../packages/calculo-notas/test/valoracion.test.ts), [verificar-valoracion.ts](../../services/ms-academico/test/seguridad/verificar-valoracion.ts) |
| `T1201-C` | 01/12 | Pantalla de valoración de logros por asignatura | Christian (`@cmbonifaz`) | Terminado *(en `dev`)* | Commit `9192367`, [PantallaValoracionLogros.tsx](../../apps/pwa/src/componentes/PantallaValoracionLogros.tsx) |
| `T1201-M` | 01/12 | Servicio de valoración de logros por curso, refuerzo y promedio | Marcelo (`@cmacuna7`) | Pendiente | — |
| `T1202-A` | 02/12 | Redis como caché del tablero y Prometheus + Grafana con métricas de los 3 servicios | Abner (`@adarboleda`) | Terminado *(PR #279)* | Commits `eee18fa` / `d26b352` / `75964d6`, [cache-tablero.service.ts](../../services/ms-academico/src/cache/cache-tablero.service.ts), [aulaconecta.json](../../infra/monitoreo/grafana/dashboards/aulaconecta.json) |
| `T1202-C` | 02/12 | Tablero del Administrador con gráficos SVG (`RF-25`) | Christian (`@cmbonifaz`) | Terminado *(en `dev`, Sonar `S3923` resuelto en `8b080cb`)* | Commit `43087d6`, [PantallaTableroAdministrador.tsx](../../apps/pwa/src/componentes/PantallaTableroAdministrador.tsx) |
| `T1202-M` | 02/12 | API del tablero con índices y vistas SQL | Marcelo (`@cmacuna7`) | Pendiente | — |
| `T1203-A` | 03/12 | Pruebas de exportación segura a Excel (inyección de fórmulas OWASP, `RF-26`) | Abner (`@adarboleda`) | Terminado *(PR #280, Sonar `S8786` en `9aa4fe9`)* | Commit `e82f07a`, [libro-seguro.spec.ts](../../services/ms-academico/src/exportacion/libro-seguro.spec.ts), [verificar-exportacion.ts](../../services/ms-academico/test/seguridad/verificar-exportacion.ts) |
| `T1203-C` | 03/12 | Importador de calificaciones con vista previa y exportación `.xlsx` (`RF-26`, `RF-27`) | Christian (`@cmbonifaz`) | Terminado *(en `dev`)* | Commit `0ee94c5`, [PantallaImportadorCalificaciones.tsx](../../apps/pwa/src/componentes/PantallaImportadorCalificaciones.tsx) |
| `T1203-M` | 03/12 | Exportación a Excel con el formato para los sistemas oficiales | Marcelo (`@cmacuna7`) | Pendiente | — |
| `T1204-A` | 04/12 | Prueba k6 del tablero del estudiante con 500 usuarios virtuales (`RNF-06`) | Abner (`@adarboleda`) | Terminado *(PR #281)* | Commit `0e044e2`, [tablero-estudiante.js](../../tests/carga/tablero-estudiante.js), [tests/carga/README.md](../../tests/carga/README.md) |
| `T1204-C` | 04/12 | Tablero del estudiante con alerta menor a 7 y horario semanal (`RF-28`, `RF-37`) | Christian (`@cmbonifaz`) | Terminado *(en `dev`)* | Commit `f09b022`, [PantallaTableroEstudiante.tsx](../../apps/pwa/src/componentes/PantallaTableroEstudiante.tsx) |
| `T1204-M` | 04/12 | API del tablero y del calendario del estudiante | Marcelo (`@cmacuna7`) | Pendiente | — |
| `T1207-A` | 07/12 | Pruebas de acceso del representante solo a sus representados (`RF-38`) | Abner (`@adarboleda`) | Pendiente *(cobertura base previa en `privacidad.e2e.spec.ts`)* | — |
| `T1207-C` | 07/12 | Vista completa del representante (notas, asistencia y calendario) | Christian (`@cmbonifaz`) | Terminado *(en `dev`)* | Commit `b25d149`, [PantallaVistaRepresentante.tsx](../../apps/pwa/src/componentes/PantallaVistaRepresentante.tsx), [vista-representante.spec.ts](../../apps/pwa/e2e/vista-representante.spec.ts) |
| `T1207-M` | 07/12 | Rol y endpoints del representante, con varios representados | Marcelo (`@cmacuna7`) | Pendiente | — |
| `T1208-A` | 08/12 | PR `dev → test` del sprint 6 | Abner (`@adarboleda`) | Pendiente | — |
| `T1208-C` | 08/12 | Informe del sprint 6 con indicadores | Christian (`@cmbonifaz`) | Terminado *(en entrega)* | [sprint06.md](sprint06.md) |
| `T1208-M` | 08/12 | Demostración de reportes y tableros | Marcelo (`@cmacuna7`) | Pendiente | — |

> Durante este periodo se cerró en `dev` la tarea arrastrada del Sprint 4 **`T1111-M`** (endpoints de matrícula individual, representaciones y círculo de visibilidad en `ms-academico`) mediante el `PR #283` (`99d5c43` / `d1d9cee`), después de corregir mediante `PR #282` (`e8d2d6d`) un commit directo previo que no siguió el flujo de ramas.

## Demostración

La demostración formal de reportes y tableros (`T1208-M`) y el PR `dev → test` (`T1208-A`) se encuentran **pendientes** mientras se completan los endpoints reales en `ms-academico` (`T1130-M`–`T1207-M`).

Los entregables integrados en `dev` y verificables al corte (`14/12/2026`) son:

1. **Reportería institucional y docente en la PWA (`apps/pwa`):**
   - **Hoja de estándares (`RF-23`):** distribución `DA`/`AA`/`PA`/`NA`, porcentajes de logro y riesgo por asignatura, curso y trimestre (`PantallaEstandares.tsx`).
   - **Valoración de logros (`RF-24`):** consolidado trimestral en 5 niveles (`Dominan`, `Alcanzan`, `Iniciado`, `No iniciado`, `Retirados o sin nota`), promedio y conteo con refuerzo usando `@aulaconecta/calculo-notas`.
   - **Tablero del Administrador (`RF-25`):** 4 KPIs institucionales y 3 gráficos SVG interactivos (rendimiento por curso con umbral `7.00`, distribución de desempeño en anillo y estudiantes en riesgo) con filtro por año lectivo.
   - **Importador y exportador Excel (`RF-26`, `RF-27`):** lector local `.xlsx` con vista previa, cálculo inmediato, detección de prefijos de fórmula (`=`, `+`, `-`, `@`), reporte de errores por fila y descarga segura.
2. **Seguimiento estudiantil y del representante (`RF-28`, `RF-37`, `RF-38`):**
   - **Tablero y horario del estudiante:** alertas tempranas `< 7,00`, barras de avance por materia, calendario de actividades próximas y cuadrícula semanal de lunes a viernes (`h1`–`h5`).
   - **Vista completa del representante:** selector multi-representado, pestañas unificadas de notas/alertas, historial de asistencia por estado y calendario/horario (`PantallaVistaRepresentante.tsx`).
3. **Caché Redis, observabilidad, seguridad de exportación y carga (`T1201-A`–`T1204-A`):**
   - Caché `CacheTableroService` en Redis con pruebas unitarias (`cache-tablero.spec.ts`), exportación de métricas de los 3 microservicios hacia Prometheus y tableros de Grafana (`aulaconecta.json`), escritor `.xlsx` sin fórmulas (`libro-seguro.ts`) con 90 pruebas OWASP y script de carga k6 para 500 VUs (`tablero-estudiante.js`).

## Caché, monitoreo y prueba de carga (`T1202-A` y `T1204-A`)

| Componente | Artefacto | Alcance implementado en `dev` | Evidencia |
|---|---|---|---|
| Caché del tablero | `CacheTableroService` (Redis) | Almacenamiento en caché e invalidación de indicadores del tablero para reducir carga en PostgreSQL | [cache-tablero.service.ts](../../services/ms-academico/src/cache/cache-tablero.service.ts) |
| Monitoreo y observabilidad | Prometheus + Grafana | Recolección de métricas HTTP y recursos de `ms-identidad`, `ms-academico` y `ms-notificaciones` y panel automatizado | [aulaconecta.json](../../infra/monitoreo/grafana/dashboards/aulaconecta.json) |
| Prueba de carga del tablero (`RNF-06`) | k6 · `tablero-estudiante.js` | Escenario `ramping-vus` hasta **500 usuarios virtuales** (umbral `p(95) <= 500 ms`, tasa de error `< 1 %` y verificación `tablero_solo_lo_propio == 1`) | [tablero-estudiante.js](../../tests/carga/tablero-estudiante.js), [tests/carga/README.md](../../tests/carga/README.md) |

## Indicadores

| ID | Dimensión | Indicador | Meta | Resultado al corte (`14/12`) | Fuente / Evidencia |
|---|---|---|---|---|---|
| **I-01** | Avance | Cumplimiento del sprint (`tareas completadas ÷ planificadas × 100`) | ≥ 85 % | **57,1 %** en `dev` (`12/21` tareas incluyendo `T1208-C`: `7/7` en PWA `@cmbonifaz`, `5/7` en QA/Infra `@adarboleda`, `0/7` en backend/demo `@cmacuna7`) | [Planificacion_v2.xlsx](../planificacion/Planificacion_v2.xlsx) e historial de `dev` |
| **I-02** | Avance | Avance acumulado del alcance en `dev` | 100 % al 15/01 | **Sprint 6 integrado al 57,1 % en `dev`** *(se cerró además `T1111-M` del Sprint 4 en `PR #283`; resta cerrar APIs en `ms-academico` y promover `dev → test`)* | Historial de `dev` |
| **I-03** | Calidad | Defectos detectados abiertos al cierre | Tendencia a la baja; 0 críticos | **0 defectos críticos abiertos** *(corregido Sonar `S8786` en `9aa4fe9`, Sonar `S3923` en `PantallaTableroAdministrador.tsx` en `8b080cb` y vulnerabilidades de dependencias/imagen en `66d1d19`)* | SonarQube local, `npm run lint`, `vitest` y `vite build` |
| **I-04** | Calidad | Cobertura de pruebas en la PWA | ≥ 60 % en código nuevo | **36 archivos · 111/111 pruebas en verde · 92,05 % de cobertura en líneas/sentencias** (`83,59 %` ramas; nuevas pantallas entre `76,89 %` y `99,83 %`) | `vitest run --coverage` en `apps/pwa/` |
| **I-05** | Exactitud | Exactitud de cálculos contra hojas oficiales | 100 % | **100 %** en notas (`151/151`), comportamiento (`140` filas y `715` combinaciones), ponderaciones (`5 × 143`) y valoración de logros (`21` cursos + 4 oficiales en `valoracion.test.ts`) | [packages/calculo-notas/test/](../../packages/calculo-notas/test) |
| **I-06** | Retrabajo | Historias reabiertas | ≤ 10 % | **0 % en historias de producto** *(se registró únicamente `PR #282` revirtiendo un commit directo en `dev` para reingresarlo vía rama en `PR #283`)* | Historial de PRs `#277`–`#283` |
| **I-08** | Plazos | Entregas puntuales (`sprints cerrados en fecha ÷ sprints × 100`) | 100 % | **50,0 %** acumulado (`3/6` sprints cerrados en fecha; Sprint 6 con fecha límite `08/12/2026` permanece abierto en `dev` al `14/12`) | [Planificacion_v2.xlsx](../planificacion/Planificacion_v2.xlsx) |
| **I-09** | Seguridad | Controles y vulnerabilidades críticas/altas | 0 antes de unir a `test` o `main` | **0 vulnerabilidades críticas/altas reportadas** *(parche `cross-spawn` y base Alpine en `66d1d19`, 90 pruebas OWASP en `libro-seguro.spec.ts`, suites `verificar-reportes.ts` y `verificar-exportacion.ts`)* | [services/ms-academico/test/seguridad/](../../services/ms-academico/test/seguridad) y [trazabilidad.md](../pruebas/trazabilidad.md) |
| **I-11** | Proceso | Flujo de integración de ramas `feature/* → dev` | ≥ 80 % | **100 % en PWA (`6/6` ramas `feature/T1130-C`–`T1207-C` con `lint`, `coverage` y `build`) y QA (`5/5` PRs `#277`–`#281`)**; incidente aislado de commit directo en `T1111-M` corregido vía revert (`PR #282` + `#283`) | Ramas `feature/*` y PRs en `dev` |

### Análisis de los indicadores del Sprint 6

- **I-01 e I-08 (Cumplimiento — `57,1 %` vs `≥ 85 %`):** El bloque de interfaz **PWA (`7/7`)** concluyó todas las pantallas, pruebas unitarias y E2E Playwright previstas en `Planificacion_v2.xlsx`, y **QA/Infraestructura (`5/7`)** dejó operativas la caché Redis, Prometheus/Grafana, la exportación segura y el escenario k6 de 500 usuarios virtuales. No obstante, la falta de implementación de los endpoints de reportes en `ms-academico` (`T1130-M`, `T1201-M`–`T1204-M`, `T1207-M`) volvió a impedir el cierre puntual al `08/12`, dejando abiertas `T1208-M` y `T1208-A`.
- **I-03, I-04 e I-09 (Calidad y seguridad):** La cobertura de la PWA subió de `91,05 %` (76 pruebas) en el Sprint 5 a **`92,05 %` (111 pruebas en 36 archivos)**, y todos los hallazgos de análisis estático y seguridad detectados durante el sprint (Sonar `S8786`, Sonar `S3923`, `cross-spawn` y Alpine Trivy) quedaron resueltos antes de consolidar `dev`.

## Retrospectiva (PDCA: Actuar)

- **Qué funcionó:**
  - Reutilizar el paquete `@aulaconecta/calculo-notas` y los contratos de `openapi/ms-academico.yaml` permitió completar las 6 pantallas de reportería y tableros (`RF-23` a `RF-28`, `RF-37`, `RF-38`) con `92,05 %` de cobertura y pruebas E2E en Playwright sin bloquearse esperando el backend.
  - La detección y corrección rápida de hallazgos de SonarQube (`S8786`, `S3923`) y Trivy/`npm audit` mantuvo limpio el pipeline antes de cada integración.
  - La infraestructura de caché Redis y observabilidad (`Prometheus` + `Grafana`) junto con el script k6 de 500 VUs deja listo el entorno técnico para medir latencias `p(95) <= 500 ms` apenas existan las consultas SQL reales.
- **Qué mejorar:**
  - Atender el cuello de botella acumulado en `ms-academico` (endpoints pendientes de Sprint 5 y Sprint 6), que impide ejecutar la demostración al vicerrector (`T1127-M`, `T1208-M`) y promover los cambios integrados desde `dev` hacia `test`.
  - Reforzar la protección de ramas para impedir commits directos en `dev` sin PR o validación previa, evitando re-trabajos de reversión como ocurrió antes del `PR #283`.
- **Acción de mejora para el próximo sprint (Sprint 7):**
  1. Congelar nuevas pantallas secundarias hasta nivelar y desplegar en `test` los endpoints pendientes de `ms-academico` junto con las suites `reportes.e2e.spec.ts`, `valoracion.e2e.spec.ts` y la ejecución real de `tests/carga/tablero-estudiante.js` (`500` VUs).
  2. Ejecutar las pruebas de acceso del representante (`T1207-A`), notificaciones (`RF-30`–`RF-36`) y verificación dinámica OWASP ZAP planificadas para el Sprint 7 sobre el ambiente `test` desplegado.
