# Informe del sprint 5 — Ambiente de pruebas con CD y calificaciones

**Fechas:** 16/11/2026 – 27/11/2026 *(corte técnico en `dev`: 29/11/2026)* · **Milestone:** Sprint 5 – Ambiente de pruebas con CD y calificaciones *(abierto al corte)* · **Demostración:** Pendiente (`T1127-M`)

## Meta del sprint

Habilitar el despliegue continuo al ambiente de pruebas (`test`) con datos ficticios (`seed`) y prueba E2E de inicio de sesión (`T1116`), incorporar el paquete compartido `packages/calculo-notas` con exactitud idéntica a las hojas oficiales del colegio (`T1117`, `I-05 = 100 %`), construir el módulo de calificaciones (`RF-17`, `RF-18`), tareas y retroalimentación (`RF-19`, `RF-20`), asistencia por materia y justificaciones (`RF-21`), comportamiento con 9 indicadores (`RF-22`), parámetros configurables (`RNF-10`), auditoría e historial de notas (`RNF-09`) y ejecutar la prueba de carga de línea base con k6 (`T1126-A`, 100 usuarios virtuales).

## Historias y tareas

### Bloques funcionales y requisitos comprometidos

| Requisito / Bloque | Descripción | Responsables | Estado al corte (`29/11`) | Evidencia |
|---|---|---|---|---|
| `CD test` + `Seed` | Despliegue automático a `test`, datos de prueba ficticios y E2E de login | `@adarboleda`, `@cmacuna7`, `@cmbonifaz` | Terminado en `dev` | [cd-pruebas.yml](../../.github/workflows/cd-pruebas.yml), [sembrar.ts](../../services/ms-academico/src/semilla/sembrar.ts), [login.spec.ts](../../apps/pwa/e2e/login.spec.ts) |
| `RF-17`, `RF-18` | Cálculo compartido de notas (`I-05`), libreta de calificaciones y endpoints en `ms-academico` | `@adarboleda`, `@cmacuna7`, `@cmbonifaz` | Terminado en `dev` | [packages/calculo-notas/](../../packages/calculo-notas/src/index.ts), [calificaciones/](../../services/ms-academico/src/calificaciones), [PantallaLibretaCalificaciones.tsx](../../apps/pwa/src/componentes/PantallaLibretaCalificaciones.tsx) |
| `RF-19`, `RF-20` | Tareas, pruebas, proyectos, entrega estudiantil, nota y retroalimentación | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Parcial *(pantallas PWA, E2E Playwright y suites XSS/403 listas; faltan endpoints en `ms-academico`)* | [PantallaTareas.tsx](../../apps/pwa/src/componentes/PantallaTareas.tsx), [VistaTareasEstudiante.tsx](../../apps/pwa/src/componentes/VistaTareasEstudiante.tsx), [verificar-tareas.ts](../../services/ms-academico/test/seguridad/verificar-tareas.ts), [verificar-acceso-notas.ts](../../services/ms-academico/test/seguridad/verificar-acceso-notas.ts) |
| `RF-21` | Asistencia por materia y justificación de faltas (toma rápida móvil) | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Parcial *(pantalla PWA móvil, E2E y suite de reglas RF-21 listas; faltan endpoints en `ms-academico`)* | [PantallaAsistencia.tsx](../../apps/pwa/src/componentes/PantallaAsistencia.tsx), [asistencia.spec.ts](../../apps/pwa/e2e/asistencia.spec.ts), [verificar-asistencia.ts](../../services/ms-academico/test/seguridad/verificar-asistencia.ts) |
| `RF-22` | Registro de comportamiento con 9 indicadores (4 cognitivos, 5 sociales) | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Parcial *(pantalla PWA, cálculo oráculo y 715 combinaciones listos; faltan endpoints en `ms-academico`)* | [PantallaComportamiento.tsx](../../apps/pwa/src/componentes/PantallaComportamiento.tsx), [comportamiento.test.ts](../../packages/calculo-notas/test/comportamiento.test.ts) |
| `RNF-10` | Parámetros configurables (ponderaciones, escalas y textos de comportamiento) | `@adarboleda`, `@cmbonifaz`, `@cmacuna7` | Parcial *(pantalla PWA, pruebas de recálculo y suite de parámetros listas; faltan endpoints en `ms-academico`)* | [PantallaParametros.tsx](../../apps/pwa/src/componentes/PantallaParametros.tsx), [ponderaciones.test.ts](../../packages/calculo-notas/test/ponderaciones.test.ts), [verificar-parametros.ts](../../services/ms-academico/test/seguridad/verificar-parametros.ts) |
| `RNF-09` + `k6` | Historial de cambios de notas en la interfaz, auditoría en BD y línea base k6 | `@cmbonifaz`, `@adarboleda`, `@cmacuna7` | Parcial *(modal de historial de notas y E2E en PWA terminados; faltan auditoría en `ms-academico` y script `tests/carga/baseline.js`)* | [ModalHistorialNota.tsx](../../apps/pwa/src/componentes/ModalHistorialNota.tsx), [historial-notas.spec.ts](../../apps/pwa/e2e/historial-notas.spec.ts), [tests/carga/README.md](../../tests/carga/README.md) |

### Tareas ejecutadas y pendientes en el sprint (`T1116` – `T1127`)

| Código | Fecha ref. | Actividad / Subactividad | Responsable | Estado al corte (`29/11`) | Evidencia |
|---|---|---|---|---|---|
| `T1116-A` | 16/11 | Despliegue continuo a la rama `test` (`cd-pruebas.yml`) | Abner (`@adarboleda`) | Terminado *(PR #269)* | Commit `669f0ef`, [cd-pruebas.yml](../../.github/workflows/cd-pruebas.yml) |
| `T1116-C` | 16/11 | Prueba E2E de login con Playwright contra ambiente de pruebas | Christian (`@cmbonifaz`) | Terminado | Commit `6808d71`, [login.spec.ts](../../apps/pwa/e2e/login.spec.ts) |
| `T1116-M` | 16/11 | Datos de prueba ficticios (`seed`) para los 3 servicios | Marcelo (`@cmacuna7`) | Terminado en `dev` | Commits `a42f864` / `7734e75` / `48c09fb`, [sembrar.ts](../../services/ms-academico/src/semilla/sembrar.ts) |
| `T1117-A` | 17/11 | Paquete `calculo-notas` y pruebas parametrizadas con hoja oficial anonimizada (`I-05`) | Abner (`@adarboleda`) | Terminado *(PR #270)* | Commit `311c86f`, [hoja-oficial.test.ts](../../packages/calculo-notas/test/hoja-oficial.test.ts) |
| `T1117-C` | 17/11 | Uso de `@aulaconecta/calculo-notas` en la PWA para cálculo inmediato | Christian (`@cmbonifaz`) | Terminado | Commit `7b46c40`, [PantallaCalculoNotas.tsx](../../apps/pwa/src/componentes/PantallaCalculoNotas.tsx) |
| `T1117-M` | 17/11 | Integración de `packages/calculo-notas` en `ms-academico` (postinstall, imagen y CI) | Marcelo (`@cmacuna7`) | Terminado en `dev` | Commit `c5682b7` |
| `T1118-A` | 18/11 | Pruebas de exactitud servidor vs. hoja oficial y solo docente de materia califica | Abner (`@adarboleda`) | Terminado *(PR #271)* | Commit `8cdc355`, [verificar-calificaciones.ts](../../services/ms-academico/test/seguridad/verificar-calificaciones.ts) |
| `T1118-C` | 18/11 | Libreta de calificaciones con bloques, refuerzo, proyecto y examen | Christian (`@cmbonifaz`) | Terminado | Commit `9bafd98`, [PantallaLibretaCalificaciones.tsx](../../apps/pwa/src/componentes/PantallaLibretaCalificaciones.tsx) |
| `T1118-M` | 18/11 | Endpoints de calificaciones que recalculan en el servidor con `calculo-notas` | Marcelo (`@cmacuna7`) | Terminado en `dev` | Commits `5ddf553` / `b91ca3b`, [calificaciones.e2e.spec.ts](../../services/ms-academico/test/calificaciones.e2e.spec.ts) |
| `T1119-A` | 19/11 | Pruebas de autorización de tareas y saneamiento de texto (`XSS`) | Abner (`@adarboleda`) | Terminado *(PR #272)* | Commit `483f5b0`, [verificar-tareas.ts](../../services/ms-academico/test/seguridad/verificar-tareas.ts), [PantallaTareas.xss.test.tsx](../../apps/pwa/src/componentes/PantallaTareas.xss.test.tsx) |
| `T1119-C` | 19/11 | Pantallas de tareas del docente y estudiante con prueba E2E | Christian (`@cmbonifaz`) | Terminado | Commit `5a8dcdb`, [PantallaTareas.tsx](../../apps/pwa/src/componentes/PantallaTareas.tsx), [tareas.spec.ts](../../apps/pwa/e2e/tareas.spec.ts) |
| `T1119-M` | 19/11 | Endpoints de tareas con fecha de entrega en `ms-academico` | Marcelo (`@cmacuna7`) | Pendiente | — |
| `T1120-A` | 20/11 | Pruebas de acceso a notas: el estudiante solo ve las suyas (`RF-20`, `RNF-04`) | Abner (`@adarboleda`) | Terminado *(PR #274)* | Commit `abfbb8f`, [verificar-acceso-notas.ts](../../services/ms-academico/test/seguridad/verificar-acceso-notas.ts) |
| `T1120-C` | 20/11 | Vista de tareas calificadas del estudiante con nota y retroalimentación | Christian (`@cmbonifaz`) | Terminado | Commit `9d1031e`, [VistaTareasEstudiante.tsx](../../apps/pwa/src/componentes/VistaTareasEstudiante.tsx) |
| `T1120-M` | 20/11 | Endpoints de entregas, nota y retroalimentación en `ms-academico` | Marcelo (`@cmacuna7`) | Pendiente | — |
| `T1123-A` | 23/11 | Pruebas de asistencia y de quién puede justificar (`RF-21`) | Abner (`@adarboleda`) | Terminado *(PR #273)* | Commit `43e4e26`, [verificar-asistencia.ts](../../services/ms-academico/test/seguridad/verificar-asistencia.ts) |
| `T1123-C` | 23/11 | Pantalla de toma de asistencia rápida pensada para celular | Christian (`@cmbonifaz`) | Terminado | Commit `c7a04b4`, [PantallaAsistencia.tsx](../../apps/pwa/src/componentes/PantallaAsistencia.tsx), [asistencia.spec.ts](../../apps/pwa/e2e/asistencia.spec.ts) |
| `T1123-M` | 23/11 | Endpoints de asistencia, atrasos y justificación en `ms-academico` | Marcelo (`@cmacuna7`) | Pendiente | — |
| `T1124-A` | 24/11 | Pruebas del cálculo de comportamiento contra la hoja oficial (`RF-22`) | Abner (`@adarboleda`) | Terminado *(PR #275)* | Commit `47c3ffe`, [comportamiento.test.ts](../../packages/calculo-notas/test/comportamiento.test.ts) |
| `T1124-C` | 24/11 | Pantalla de registro de comportamiento con 9 indicadores | Christian (`@cmbonifaz`) | Terminado | Commit `ff6c77e`, [PantallaComportamiento.tsx](../../apps/pwa/src/componentes/PantallaComportamiento.tsx), [comportamiento.spec.ts](../../apps/pwa/e2e/comportamiento.spec.ts) |
| `T1124-M` | 24/11 | Endpoints de comportamiento con 9 indicadores y cálculo del cualitativo | Marcelo (`@cmacuna7`) | Pendiente | — |
| `T1125-A` | 25/11 | Pruebas de recálculo de notas al cambiar una ponderación (`RNF-10`) | Abner (`@adarboleda`) | Terminado *(PR #276)* | Commit `101bbb9`, [ponderaciones.test.ts](../../packages/calculo-notas/test/ponderaciones.test.ts), [verificar-parametros.ts](../../services/ms-academico/test/seguridad/verificar-parametros.ts) |
| `T1125-C` | 25/11 | Pantalla de parámetros configurables del administrador | Christian (`@cmbonifaz`) | Terminado | Commit `79dfb00`, [PantallaParametros.tsx](../../apps/pwa/src/componentes/PantallaParametros.tsx), [parametros.spec.ts](../../apps/pwa/e2e/parametros.spec.ts) |
| `T1125-M` | 25/11 | Endpoints de ponderaciones, escalas y textos con recálculo de notas | Marcelo (`@cmacuna7`) | Pendiente | — |
| `T1126-A` | 26/11 | Script k6 de línea base: 100 usuarios virtuales en login y libreta de calificaciones | Abner (`@adarboleda`) | Pendiente | [tests/carga/README.md](../../tests/carga/README.md) |
| `T1126-C` | 26/11 | Historial de cambios de una nota en la interfaz | Christian (`@cmbonifaz`) | Terminado | Commit `58a14f6`, [ModalHistorialNota.tsx](../../apps/pwa/src/componentes/ModalHistorialNota.tsx), [historial-notas.spec.ts](../../apps/pwa/e2e/historial-notas.spec.ts) |
| `T1126-M` | 26/11 | Tabla de auditoría de notas (`RNF-09`) y bloqueo al cerrar el trimestre | Marcelo (`@cmacuna7`) | Pendiente | — |
| `T1127-A` | 27/11 | PR `dev → test` del sprint 5 | Abner (`@adarboleda`) | Pendiente | — |
| `T1127-C` | 27/11 | Informe del sprint 5 con indicadores y resultado de k6 | Christian (`@cmbonifaz`) | Terminado *(en entrega)* | [sprint05.md](sprint05.md) |
| `T1127-M` | 27/11 | Demostración del módulo de calificaciones con el vicerrector | Marcelo (`@cmacuna7`) | Pendiente | — |

> Durante este periodo también se integró en `dev` el commit `8f7ce78` (`T1110-M`: endpoints de personas con cuenta en `ms-identidad` y de asignación docente–materia–curso con horarios, [personas-asignaciones.e2e.spec.ts](../../services/ms-academico/test/personas-asignaciones.e2e.spec.ts)), cerrando uno de los pendientes arrastrados del Sprint 4.

## Demostración

La demostración formal al vicerrector (`T1127-M`) y la promoción `dev → test` del sprint (`T1127-A`) se encuentran **pendientes** hasta completar la prueba de carga de línea base (`T1126-A`) y los endpoints pendientes de `ms-academico` (`T1119-M`–`T1126-M`).

Los entregables integrados en `dev` y demostrables al corte (`29/11/2026`) son:

1. **Despliegue continuo y cálculo oficial (`packages/calculo-notas` y `ms-academico`):**
   - Pipeline `cd-pruebas.yml` con despliegue a `test`, datos de prueba ficticios (`seed`) y prueba E2E de inicio de sesión (`e2e/login.spec.ts`).
   - Paquete `@aulaconecta/calculo-notas` validado con **151 filas** de la hoja oficial anonimizada (120 estudiantes generados y 31 casos límite), integrado en `ms-academico` (`PUT /calificaciones`) y en la PWA.
2. **Módulo completo de calificaciones, tareas, asistencia, comportamiento y parámetros en la PWA:**
   - **Libreta de calificaciones e historial de notas:** cálculo inmediato en la interfaz, libreta individual, alertas `< 7,00`, bloqueo en trimestre cerrado y modal de historial inalterable (`Anterior → Nuevo`, autor y fecha) en `ModalHistorialNota.tsx`.
   - **Tareas y vista del estudiante (`RF-19`, `RF-20`):** publicación y calificación docente, vista estudiantil con promedio, equivalencias (`DA`, `AA`, `PA`, `NA`), alerta de refuerzo y detalle de retroalimentación en texto plano.
   - **Asistencia rápida móvil (`RF-21`):** tarjetas táctiles (`Presente`, `Falta`, `Atraso`, `Justificada`), "Marcar todos presentes", aprobación de solicitudes de justificación y confirmación obligatoria al revertir una falta justificada.
   - **Comportamiento (`RF-22`) y parámetros (`RNF-10`):** evaluación de los 9 indicadores con cálculo automático de cualitativo (`A`–`E`) y administración de ponderaciones (con simulador en vivo), escalas cualitativas y textos oficiales.
3. **Suites preventivas de seguridad y exactitud:**
   - Contratos de autorización y saneamiento XSS (`verificar-tareas.ts`, `verificar-acceso-notas.ts` con 51 pruebas `403`, `verificar-asistencia.ts`, `verificar-parametros.ts`), comportamiento (`715` combinaciones + `140` filas) y ponderaciones (`5` escenarios × `143` filas).

## Resultado de la prueba de carga de línea base (k6 — `T1126-A`)

Al corte del `29/11/2026`, la carpeta [tests/carga/](../../tests/carga/README.md) contiene únicamente la definición documental del escenario (`README.md`); el script `tests/carga/baseline.js` y el reporte de ejecución de k6 (`T1126-A`) aún no han sido fusionados en `dev`.

| Parámetro del escenario planificado | Valor comprometido | Estado al corte (`29/11`) |
|---|---|---|
| Herramienta y artefacto | k6 · `tests/carga/baseline.js` | **Pendiente de integración** |
| Carga objetivo | 100 usuarios virtuales simultáneos | Sin ejecución registrada en `dev` |
| Flujos evaluados | Inicio de sesión (`ms-identidad`) y libreta de calificaciones (`ms-academico`) | Sin métricas recolectadas aún |
| Criterio de referencia (`RNF-06`) | Línea base previa a la prueba de 460 usuarios (Sprint 9) | Pendiente de reporte antes del PR `dev → test` (`T1127-A`) |

## Indicadores

| ID | Dimensión | Indicador | Meta | Resultado al corte (`29/11`) | Fuente / Evidencia |
|---|---|---|---|---|---|
| **I-01** | Avance | Cumplimiento del sprint (`tareas completadas ÷ planificadas × 100`) | ≥ 85 % | **70,0 %** en `dev` (`21/30` tareas incluyendo `T1127-C`; `10/10` en PWA `@cmbonifaz`, `8/10` en QA/seguridad `@adarboleda`, `3/10` en backend/demo `@cmacuna7`) | [Planificacion_v2.xlsx](../planificacion/Planificacion_v2.xlsx) y commits en `dev` |
| **I-02** | Avance | Avance acumulado del alcance en `dev` | 100 % al 15/01 | **Sprint 5 integrado al 70,0 % en `dev`** *(se sumó `T1110-M` del Sprint 4; falta promover el lote del Sprint 5 hacia `test` mediante `T1127-A`)* | Historial de `dev` |
| **I-03** | Calidad | Defectos detectados abiertos al cierre | Tendencia a la baja; 0 críticos | **0 defectos críticos abiertos en PWA** (`npm run lint`, `vitest` y `vite build` en verde tras la última entrega `58a14f6`); pendiente validación de endpoints faltantes en `ms-academico` | Ejecución local PWA (`tsc --noEmit`, `vitest`, `vite build`) |
| **I-04** | Calidad | Cobertura de pruebas en la PWA | ≥ 60 % en código nuevo | **24 archivos · 76/76 pruebas en verde · 91,05 % de cobertura en líneas/sentencias** (`83,06 %` ramas) | `vitest run --coverage` en `apps/pwa/` |
| **I-05** | Exactitud | Exactitud de cálculos contra hojas oficiales | 100 % | **100 %** en notas (`151/151` filas en `hoja-oficial.test.ts`), comportamiento (`140` filas y `715` combinaciones en `comportamiento.test.ts`) y ponderaciones (`5` escenarios × `143` filas en `ponderaciones.test.ts`) | [packages/calculo-notas/test/](../../packages/calculo-notas/test) |
| **I-06** | Retrabajo | Historias reabiertas | ≤ 10 % | **0 %** *(ninguna entrega cerrada del sprint fue reabierta por defectos de cálculo o UI)* | Historial de PRs `#269`–`#276` y merges en `dev` |
| **I-08** | Plazos | Entregas puntuales (`sprints cerrados en fecha ÷ sprints × 100`) | 100 % | **60 %** acumulado (`3/5` sprints cerrados en fecha; Sprint 5 con fecha límite `27/11/2026` permanece abierto en `dev` al `29/11` por pendientes de backend, k6 y demo) | [Planificacion_v2.xlsx](../planificacion/Planificacion_v2.xlsx) |
| **I-09** | Seguridad | Controles y vulnerabilidades críticas/altas | 0 antes de unir a `test` o `main` | **Suites preventivas en verde en `dev`** (`51` pruebas `403` de acceso a notas, pruebas XSS en tareas e historial, autorización en asistencia y parámetros; `0` secretos nuevos tras `.gitleaksignore` en `48c09fb`) | [services/ms-academico/test/seguridad/](../../services/ms-academico/test/seguridad) y [trazabilidad.md](../pruebas/trazabilidad.md) |
| **I-11** | Proceso | Flujo de integración de ramas `feature/* → dev` | ≥ 80 % | **100 % en las entregas PWA del sprint** (`8/8` ramas `feature/T1116-C` a `T1126-C` validadas con `tsc --noEmit`, `vitest` y `vite build` antes de fusionar a `dev`, sin commits directos sin probar) | Ramas `feature/T11*-C-*` en `dev` |

### Análisis de los indicadores del Sprint 5

- **I-01 e I-08 (Cumplimiento — `70,0 %` vs `≥ 85 %`):** El frente de **frontend PWA (`10/10`)** y el de **pruebas/calidad (`8/10`)** completaron todas las pantallas, E2E y suites de contrato previstas en `Planificacion_v2.xlsx`, mientras que `ms-academico` completó `seed`, integración de `calculo-notas`, `T1118-M` y `T1110-M`, quedando pendientes los endpoints `T1119-M`–`T1126-M`, el script k6 (`T1126-A`), la demostración (`T1127-M`) y la promoción `dev → test` (`T1127-A`).
- **I-04 e I-05 (Calidad y exactitud):** El paquete compartido `@aulaconecta/calculo-notas` consolidó una única fuente de verdad entre frontend y backend (`100 %` de exactitud frente a la hoja oficial, comportamiento y ponderaciones), y todas las pantallas de la PWA superan el umbral del `60 %` alcanzando **91,05 % de cobertura global** con **76 pruebas pasando**.

## Retrospectiva (PDCA: Actuar)

- **Qué funcionó:**
  - El trabajo en ramas `feature/T11xx-C-*` con validación previa de `tsc --noEmit`, `vitest run --coverage` y `vite build` antes de fusionar a `dev` eliminó las regresiones en el frontend.
  - Compartir `packages/calculo-notas` garantizó el 100 % de paridad entre la libreta en la PWA y los endpoints de `ms-academico`, además de habilitar pruebas automáticas tempranas para comportamiento y ponderaciones.
  - Las pruebas de seguridad y contratos OpenAPI (`verificar-*.ts`) permitieron construir las pantallas de tareas, asistencia, comportamiento, parámetros e historial de notas sin quedar bloqueados.
- **Qué mejorar:**
  - Reducir el desfase entre el cierre de pantallas/pruebas (`-C` / `-A`) y la entrega de endpoints en `ms-academico` (`-M`), que volvió a impedir cerrar la demostración (`T1127-M`) y el PR `dev → test` (`T1127-A`) en la fecha límite del sprint (`27/11`).
  - No dejar la prueba de carga k6 (`T1126-A`) para el último día antes del cierre del sprint cuando los endpoints objetivo todavía están en desarrollo.
- **Acción de mejora para el próximo sprint (Sprint 6):**
  1. Priorizar el cierre de los endpoints pendientes de `ms-academico` (`T1119-M`–`T1126-M`) junto con la ejecución del script k6 de línea base (`tests/carga/baseline.js`) para aprobar el PR `dev → test` (`T1127-A`) y realizar la demostración al vicerrector (`T1127-M`).
  2. Mantener la práctica de validación local obligatoria (`lint`, `test:coverage` y `build`) en cada rama `feature/*` antes de integrar a `dev` en las historias de reportes y tablero del estudiante (`RF-23`–`RF-28`, `RF-37`, `RF-38`).
