# Trazabilidad de los casos de prueba

Relaciona los casos de prueba del documento integrado ([Grupo01_Taller2_1.pdf](../analisis/Grupo01_Taller2_1.pdf), v1.0 del 10/11/2026) con las pruebas automáticas del repositorio. Todas corren en cada ejecución del CI (`.github/workflows/ci.yml`).

**Estados:**
- **Automatizado:** el caso completo tiene pruebas que lo cubren.
- **Parcial:** ya se prueba una parte (controles de seguridad o la implementación de referencia) y falta el endpoint real o la pantalla.
- **Pendiente:** se construye en el sprint indicado.

Corte: 16/11/2026, inicio del sprint 5.

## Requisitos funcionales

| Caso | Requisito | Estado | Pruebas |
|---|---|---|---|
| CP-01 | RF-01 · cinco roles contra la matriz de permisos | Parcial | ms-identidad: `UsuariosTests`, `AuditoriaTests`, `ClaveTemporalTests` y `TokenServicioTests` (403 por rol y por token de servicio). ms-academico: `test/autenticacion.e2e.spec.ts` (guardia JWT por rol) y la suite `verificar-endpoint.ts` (403 para cada rol sin permiso). PWA: rutas por rol en `App.test.tsx`. Falta el recorrido de las cinco cuentas cuando existan todos los endpoints |
| CP-02 | RF-02 · nombre de usuario con repetidos, tildes y ñ | Automatizado | `GeneradorNombreUsuarioTests`, `UsuariosTests.conNombresRepetidosAgregaUnNumero` |
| CP-03 | RF-03 v1.1 · clave temporal vigente, vencida y reutilizada | Automatizado | `ClaveTemporalTests` (un solo uso, vencimiento a las 72 h, inicios simultáneos, nueva clave de la secretaría) y la prueba de integración `test/integracion/identidad.integracion.ts` contra ms-identidad real. PWA: `ClaveTemporal.test.tsx` y `PantallasAcceso.test.tsx` (clave usada y vencida) |
| CP-04 | RF-04 · nómina válida y con errores | Parcial | Controles de carga del archivo: `src/importacion/*.spec.ts`, `referencia-carga.spec.ts` (47 archivos inválidos) y `carga.e2e.spec.ts`, que se aplica al importador real cuando exista. Falta el reporte por fila de T1112-M (cédula y duplicados) |
| CP-05 | RF-05 · docente y asignación | Parcial | Pantalla y E2E de Playwright: `apps/pwa/e2e/docentes.spec.ts`. Faltan los endpoints de T1110-M |
| CP-06 | RF-06 · cursos, paralelos y materias | Automatizado | `endpoints-academicos.e2e.spec.ts` contra los endpoints reales `/cursos` y `/materias` sobre PostgreSQL: roles, validación, inyección y duplicados (también el código de materia). Esquema: `test/base-datos/esquema.bd.spec.ts`. PWA: `PantallaConfiguracionAcademica.test.tsx` |
| CP-07 | RF-07 · fechas del año lectivo y trimestres | Automatizado | `endpoints-academicos.e2e.spec.ts` contra `/anios-lectivos` y `/periodos` reales: trimestre 1 a 3, fin antes del inicio, fuera del año lectivo, superposición y duplicado. PWA: pestaña de trimestres en `PantallaConfiguracionAcademica.test.tsx` |
| CP-17 | RF-17 · registro de aportes por el docente de la materia | Parcial | `verificar-calificaciones.ts` (T1118-A) contra la referencia: solo el docente asignado a esa materia en ese curso califica (403 para los demás roles y docentes), versión vieja 409 y validación de aportes. Se aplica sola a los endpoints de T1118-M (`calificaciones.e2e.spec.ts`) |
| CP-18 | RF-18 · cálculo de la nota final en el servidor | Parcial | Exactitud del servidor contra la hoja oficial anonimizada: 143 de 143 casos en la referencia, que calcula con `packages/calculo-notas`. Falta el endpoint real (T1118-M) |
| CP-21 | RF-21 · asistencia por materia y justificación de faltas | Parcial | `verificar-asistencia.ts` (T1123-A) contra la referencia: solo el docente de la materia registra y aprueba la justificación, el estudiante solo la solicita, fecha fuera del año lectivo 400, confirmación al volver a FALTA una falta justificada (409) y lectura solo de lo propio. Se aplica sola a los endpoints de T1123-M (`asistencia.e2e.spec.ts`). Falta el aviso de la falta (RF-31) |
| CP-22 | RF-22 · registro de comportamiento con nueve indicadores | Parcial | `packages/calculo-notas/test/comportamiento.test.ts` (T1124-A): 140 filas de la hoja de comportamiento anonimizada y las 715 combinaciones de escalas contra un oráculo de fracciones exactas (nota truncada, cualitativo A a E, descripción). Indicador I-05 de comportamiento en el resumen del CI. Falta el endpoint (T1124-M) y quién registra (docente tutor) |
| CP-38 | RF-38 · el representante ve solo a sus representados | Parcial | `verificar-privacidad.ts` contra la referencia (`referencia-privacidad.spec.ts`); se aplica sola a los endpoints de T1111-M (`privacidad.e2e.spec.ts`) |
| CP-19 | RF-19 · tareas con fecha dentro del trimestre | Parcial | `verificar-tareas.ts` (T1119-A) contra la referencia: solo el docente de la asignación crea; fecha fuera del trimestre o de otro año lectivo se rechaza; el curso ve sus tareas. Se aplica sola a los endpoints de T1119-M (`tareas.e2e.spec.ts`). PWA: `PantallaTareas.test.tsx` y `e2e/tareas.spec.ts` |
| CP-20 | RF-20 · nota y retroalimentación de cada tarea | Parcial | `verificar-tareas.ts`: solo el docente de la tarea califica, nota de 0 a 10, versión vieja 409, cada estudiante ve solo su nota y comentario. Falta el endpoint real (T1119-M) Matriz de acceso a notas (T1120-A, `verificar-acceso-notas.ts`): 51 pruebas de 403 y 35 de "ve solo lo suyo" contra la referencia, con reporte 403 por persona en el CI. |
| CP-24 | RF-24 · valoración de logros con cantidades y porcentajes | Parcial | `packages/calculo-notas/test/valoracion.test.ts` (T1201-A): 21 cursos contra un oráculo de fracciones exactas, incluidas las 5 columnas del reporte validado en el prototipo (PRT-07) y los 4 cursos de la hoja oficial desde sus aportes. `verificar-valoracion.ts` contra la referencia: el reporte del servidor para un curso de 30 estudiantes coincide con el oráculo, y el trimestre sin notas avisa. Se aplica sola a los endpoints de T1201-M (`valoracion.e2e.spec.ts`) |
| CP-23 a CP-25 y CP-28 (acceso) | RF-23 · hoja de estándares, RF-24 · valoración de logros, RF-25 · tablero institucional, RF-28 · tablero del estudiante | Parcial | `verificar-reportes.ts` (T1130-A) contra la referencia: estándares y valoración de logros solo para el administrador y el docente de la asignación (403 idéntico para una ajena y una inventada; la secretaría tampoco, RN-17), y cada reporte cuenta solo esa asignación y ese trimestre; tablero institucional solo para el administrador; mi tablero solo el estudiante y su representante. Se aplica sola a los endpoints de T1130-M (`reportes.e2e.spec.ts`). Falta la exactitud de los conteos contra la hoja oficial (CP-23 y CP-24) |
| CP-26 (seguridad) | RF-26 · exportar notas finales a Excel | Parcial | `src/exportacion/libro-seguro.spec.ts` (T1203-A): 90 pruebas de inyección de fórmulas (OWASP) sobre el escritor del libro. `verificar-exportacion.ts` contra la referencia: archivo sin fórmulas, macros, vínculos ni cédulas; notas numéricas solo de la asignación; filas INCOMPLETA; adjunto seguro y no-store; acceso por rol. Contra el servicio real ya corre la barrera de entrada (`POST /personas`). Falta el formato oficial de columnas (T1203-M) |
| CP-16 | RF-16 · acceso al calendario por rol | Parcial | `apps/pwa/e2e/calendario-roles.spec.ts` (T1217-A): verifica acceso al calendario del seguimiento para estudiante y representante, y bloqueo para administrador, secretaría y docente. Usa respuestas mockeadas porque el generador de calendario T1217-M (#69) aún no está disponible. |
| CP-08 a CP-15, CP-27, CP-29 a CP-37 y CP-39 | RF-08 a RF-15, RF-27, RF-29 a RF-37 y RF-39 | Pendiente | Sprints 5 a 8 según la sección 9.2 del documento |

## Requisitos no funcionales

| Caso | Requisito | Estado | Pruebas |
|---|---|---|---|
| CP-N04 | RNF-04 · 0 accesos a datos ajenos | Parcial | Suite de privacidad: 34 pruebas, 19 de ellas de 403, contra la referencia. Se aplica a los endpoints reales cuando existan. El resumen del job `academico / ms-academico` cuenta las pruebas de 403 Notas (T1120-A): matriz de acceso de calificaciones y entregas, 51 pruebas de 403 por implementación. |
| CP-N09 | RNF-09 · registro inalterable | Parcial | Bitácora de accesos: `AuditoriaTests.laBitacoraNoSePuedeAlterarNiDesdeElServicio` y `MigracionFlywayTests`. `services/ms-academico/test/base-datos/auditoria-planificaciones.bd.spec.ts` (T1215-A) verifica snapshots consultables de aprobaciones/cambios y que PostgreSQL rechace `UPDATE`, `DELETE` y `TRUNCATE`. Falta conectar el servicio de auditoría con los endpoints de planificación y completar la auditoría de notas (T1126-M). |
| CP-N12 | RNF-12 · hash, bloqueo e inactividad | Automatizado | `AutenticacionTests` (Argon2id y migración desde BCrypt), `BloqueoTests` (3 intentos, 15 min, intentos simultáneos) y `apps/pwa/src/sesion/useCierrePorInactividad.test.tsx` |
| CP-N13 | RNF-13 · validación en el servidor e inyección | Parcial | Suite de T1109-A (unas 350 pruebas por implementación), controles de carga de T1112-A y validación de ms-identidad (`UsuariosTests.rechazaDatosInvalidos`, `TokenServicioTests.validaLaSolicitud`). Falta el análisis dinámico con OWASP ZAP (sprint 7). Texto libre y enlaces de tareas (T1119-A): `@TextoLibre`, `@EnlaceSeguro`, suite de XSS (69 pruebas por implementación) y `PantallaTareas.xss.test.tsx` en la PWA |
| CP-N14 | RNF-14 · HTTPS con TLS 1.2 o superior | Parcial | `infra/traefik/dinamico.yml` (`minVersion: VersionTLS12`, HSTS y cabeceras). Falta el escaneo dinámico con OWASP ZAP (informe de seguridad del sprint 7, 18/12) |
| CP-N15 | RNF-15 · 0 secretos y 0 vulnerabilidades altas | Automatizado | Jobs `gitleaks`, `identidad` (Dependency-Check), `academico` (`npm audit`), `notificaciones` (`pip-audit`), `imagen-*` (Trivy) y `quality-pr` (SonarQube); ver [checklist_ci.md](../seguridad/checklist_ci.md) |
| CP-N01 | RNF-01 · sin conexión | Pendiente | Sprint 9 |
| CP-N02 | RNF-02 · exactitud de cálculos | Automatizado | `packages/calculo-notas/test/hoja-oficial.test.ts`: 151 filas de la hoja oficial anonimizada (120 estudiantes generados y 31 casos límite) contra un oráculo exacto en Python; indicador I-05 = 100 % en el job `calculo` del CI (T1117-A). Falta validar con el colegio la regla del promedio del curso (T1117-M) |
| CP-N05 | RNF-05 · consentimiento de avisos | Parcial | `tests/test_consentimiento.py` (T1224-A): a quien no autorizó, se dio de baja o no tiene fecha de autorización no se le prepara ni se le envía nada, tampoco si la baja llega mientras el aviso espera; el emisor simulado cuenta las llamadas. Falta el adaptador real de WhatsApp |
| CP-N06 | RNF-06 · rendimiento | Parcial | `tests/carga/tablero-estudiante.js` (T1204-A): tablero del estudiante con 500 usuarios virtuales en el stack local, p95 de 44 ms, 0 % de errores y 100 % de tableros con solo las notas propias (resultado en `tests/carga/README.md`). Monitoreo con Prometheus y Grafana (T1202-A). Falta la medición completa: 60 docentes y 400 estudiantes durante 15 min en el ambiente de pruebas (sprint 9) |
| CP-N08 | RNF-08 · respaldos | Pendiente | Sprint 9 (restauración cronometrada) |
| CP-N10 | RNF-10 · cambiar una ponderación y recalcular las notas | Parcial | `packages/calculo-notas/test/ponderaciones.test.ts` (T1125-A): 5 escenarios de ponderaciones (60/20/20 de la ficha, 50/25/25, 80/10/10, 100/0/0 y 33,33/33,33/33,34) por 143 filas de la hoja oficial contra un oráculo de fracciones exactas, y la validación (suman 100 %). `verificar-parametros.ts` contra la referencia: el administrador cambia las ponderaciones y las notas guardadas se recalculan; solo el administrador; ponderación inválida 400; versión vieja 409. Se aplica sola a los endpoints de T1125-M (`parametros.e2e.spec.ts`). Falta medir «en ≤ 10 min» con una persona y probar el trimestre cerrado |
| CP-N03, CP-N07, CP-N11 | RNF-03, RNF-07, RNF-11 | Pendiente | Sprints 5, 6 y 10 |

## Criterios de aceptación del SRS (sección 6)

| Criterio | Estado | Pruebas |
|---|---|---|
| 3 · promedio menor a 7: alerta en el tablero y aviso al representante en el historial | Parcial | [aceptacion_03_aviso_representante.md](aceptacion_03_aviso_representante.md) (T1228-A): del evento en RabbitMQ al historial con un broker real, y la alerta en `alertas.e2e.spec.ts`. Faltan el publicador de ms-academico, `GET /notificaciones` y el push |

## Integración entre servicios

| Prueba | Qué comprueba | Dónde corre |
|---|---|---|
| `test/integracion/identidad.integracion.ts` | ms-academico obtiene su token de servicio y crea una cuenta en ms-identidad real. La clave temporal sirve una vez, los tokens se validan con el JWKS y el token de servicio no sirve como persona | Job `integracion / academico-identidad` (`ci-integracion.yml`), con PostgreSQL y ms-identidad levantados con `infra/docker-compose.yml` |
