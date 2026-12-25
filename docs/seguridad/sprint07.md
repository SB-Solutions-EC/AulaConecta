# Informe de seguridad del sprint 7

**Tarea:** T1218-A · **Responsable:** Abner David Arboleda Roman · **Fecha:** 23/12/2026 · **Sprint 7** (planificación curricular, RF-09 a RF-16)

Resume lo que dicen SonarQube, Trivy y OWASP ZAP sobre el código y las imágenes del sprint 7, más los demás controles del CI que lo respaldan. Cada cifra sale de un log de GitHub Actions, de un reporte descargado o de una ejecución local de esta tarea. Lo que no se pudo comprobar está marcado como **no verificado**, con el motivo.

Estado: ✅ cumple · ⚠️ con hallazgo abierto · ➖ no verificado.

## 1. Alcance y versión analizada

| Origen | Referencia | Qué se usó |
|---|---|---|
| CI de GitHub, última ejecución verde de `dev` | [run 49911735553](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/49911735553) · commit `dc1d5cc` (PR #299) · 16/12/2026 | SonarQube, Trivy, SBOM, Gitleaks, Dependency-Check, `npm audit`, `pip-audit` |
| CI de GitHub, `dev` después de los merges #297 y #298 | [run 49924028676](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/49924028676) · commit `f2f46d7` · 16/12/2026 | Solo para explicar por qué `dev` quedó en rojo |
| CI de GitHub, PR #302 (`fix/ci-pipeline-dev`) | [run 51354212584](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/51354212584) · commit `773d90d` · 23/12/2026 | Estado actual del pipeline con las reparaciones |
| Local, esta tarea | Stack de `infra/docker-compose.yml` levantado desde el commit `773d90d` · 23/12/2026 | ZAP y un Trivy con todas las severidades |

- El código del sprint 7 está en `dev` desde el 16/12 (planificación ERCA con revisión, observaciones y aprobación, calendario por rol, flujo real del docente; PR #295 a #298).
- `dc1d5cc` es el último estado de `dev` con el CI completo en verde. Los merges #297 y #298 lo dejaron en rojo: ms-academico (`contrato.spec.ts` no podía leer `openapi/ms-academico.yaml`, con CRLF y CR sueltos), la PWA (los e2e `@sprint7` no iniciaban sesión) y, en cascada, `quality-pr`. El PR #302 corrige las tres causas y sigue abierto.
- Los datos del run 51354212584 son de la ejecución del 23/12 al cierre de este informe (15:56 UTC). `quality-pr` seguía en cola, así que no hay resultado de SonarQube para el PR #302 (sección 3).

## 2. Resumen

| Herramienta | Qué analiza | Resultado | Umbral o criterio | Enlace |
|---|---|---|---|---|
| SonarQube (quality gate) | Código de los 4 componentes y cobertura que entregan las pruebas | ✅ `PASSED` en `dc1d5cc` · ➖ sin resultado para `f2f46d7` y para el PR #302 | Quality gate del servidor local; el log solo informa aprobado o no | [quality-pr](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/49911735553/job/153829322832) |
| Trivy (imágenes) | Paquetes del sistema y de cada lenguaje en las 4 imágenes | ✅ 0 en `dc1d5cc` · ⚠️ PR #302: ms-identidad con 2 CRITICAL corregibles | Falla con HIGH o CRITICAL que tengan corrección (`--ignore-unfixed`) | [escanear ms-identidad (PR #302)](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/51354212584/job/158659244600) |
| Dependency-Check | Dependencias Java de ms-identidad | ✅ 0 vulnerabilidades (91 dependencias, 44 únicas) en `dc1d5cc` · ✅ pasa en el PR #302 | Falla con CVSS 7 o mayor | [ms-identidad](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/49911735553/job/153826511101) |
| `npm audit` | Dependencias de producción de ms-academico y la PWA | ✅ 0 en `dc1d5cc` · ⚠️ PR #302: ms-academico con 5 high | Falla con HIGH o CRITICAL | [ms-academico (PR #302)](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/51354212584/job/158657395580) |
| `pip-audit` | Dependencias de ms-notificaciones | ✅ «No known vulnerabilities found» en `dc1d5cc` | Falla con cualquier vulnerabilidad conocida | [ms-notificaciones](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/49911735553/job/153826510417) |
| Gitleaks | Secretos en todo el historial | ✅ 145 commits, «no leaks found» en `dc1d5cc` · ✅ pasa en el PR #302 | Cualquier secreto o dato personal de `.gitleaks.toml` | [gitleaks](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/49911735553/job/153826510558) |
| OWASP ZAP baseline | Cabeceras y respuestas del gateway y la PWA, sin sesión | 0 altas · 1 media · 5 bajas · 4 informativas | Sin umbral: no hay job de ZAP en el CI | Ejecución local (sección 6) |

Lo que debe atender el equipo primero: el PR #302 no puede fusionarse en verde mientras ms-identidad tenga las 2 CRITICAL de Trivy y ms-academico los 5 `npm audit` high (hallazgos H-01 y H-02). Son advisories publicados después del run del 16/12, no cambios de código del sprint.

## 3. SonarQube

Job `quality-pr` de [ci.yml](../../.github/workflows/ci.yml). Corre en el runner propio (`self-hosted, windows, x64`) contra un SonarQube local que no se puede consultar desde internet. Por eso solo se dispone de lo que imprime el scanner en el log.

### 3.1 Resultado en `dc1d5cc` (run 49911735553)

| Dato | Valor | Fuente |
|---|---|---|
| Quality gate | **PASSED** | Log: `QUALITY GATE STATUS: PASSED` |
| Servidor y scanner | SonarQube Community Build 26.11.0.134175 · SonarScanner CLI 8.1.0.6389 | Log |
| Espera del gate | `sonar.qualitygate.wait=true` (máximo 300 s); respondió en unos 5 s | Log y [ci.yml](../../.github/workflows/ci.yml) |
| Perfiles de calidad | `Sonar way core` (docker, java, js, py, ts, web, xml); `Sonar way comprehensive` (json, yaml) | Log |
| Archivos analizados | 30 Java de producción y 15 de prueba · 268 TypeScript/JavaScript · 18 Python · 5 Docker · 390 en el análisis de texto y secretos | Log |
| Duración | 34,8 s de análisis (37,4 s en total) | Log |

El scanner **no imprime las condiciones del gate ni los valores medidos** (cobertura en código nuevo, duplicación, ratings). Condiciones, número de issues y cobertura calculada por SonarQube: **no verificado**, porque el servidor es local. Para dejarlo verificable, ver la acción A-2 del sprint 8.

Antes del análisis, `quality-pr` exige las 11 etapas previas en `success` (paso «Verificar etapas previas») y comprueba que existan los 4 reportes de cobertura. Ambas comprobaciones pasaron en este run.

### 3.2 Cobertura entregada a SonarQube

Los jobs de cada servicio suben `*-resultados` y `quality-pr` los descarga. Los porcentajes salen de los logs de esos jobs (y del `jacoco.xml` y el `lcov.info` de los artefactos, que expiran 7 días después del run).

| Componente | Pruebas (run 49911735553) | Cobertura | Reporte |
|---|---|---|---|
| ms-identidad | 93 pruebas, 0 fallos | Líneas 96,60 % (596/617) · ramas 86,84 % (165/190) · instrucciones 97,28 % | JaCoCo (`jacoco.xml`) |
| ms-academico | 2712 pasan, 533 omitidas, 50 archivos | Sentencias 95,23 % · ramas 87,58 % · funciones 98,29 % · líneas 95,01 % (1087/1144) | `lcov.info` |
| ms-notificaciones | 50 pasan | 91 % (285 sentencias, 20 sin cubrir) | `coverage.xml` |
| PWA | 136 pasan (Vitest, 44 archivos) y 2 e2e `@sprint7` | Sentencias y líneas 91,98 % · ramas 82,32 % · funciones 81,06 % | `lcov.info` |
| calculo-notas | No se extrajo el conteo | Líneas 100 % (115/115, calculado del `lcov.info` del artefacto) | `lcov.info` |

Advertencias del scanner en ese run, a revisar sin que hayan bloqueado nada:

- `Could not resolve 4 file paths` en los `lcov.info` de JavaScript (el primero, `playwright.config.ts`): cuatro archivos del reporte no existen en el análisis. Puede restar o desfasar algo de cobertura.
- `Missing blame information` para `services/ms-notificaciones/coverage.xml`: el reporte de cobertura quedó dentro del árbol analizado.
- `Dependency analysis skipped`: SonarQube no hace análisis de composición de software; eso lo cubren Trivy y los auditores de dependencias.
- `Missing 'sonar.java.libraries'`: el análisis de Java es menos preciso de lo posible.

### 3.3 `dev` en `f2f46d7` y PR #302

| Ejecución | Resultado de `quality-pr` | Motivo |
|---|---|---|
| [run 49924028676](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/49924028676) (`f2f46d7`) | ❌ falló en el primer paso | `Etapas previas sin aprobar: academico=failure, integracion=skipped, web=failure, imagen-academico=skipped, imagen-pwa=skipped`. SonarQube no llegó a ejecutarse ([log](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/49924028676/job/153872696909)) |
| [run 51354212584](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/51354212584) (PR #302) | ➖ en cola, sin ejecutar | El único runner propio registrado (`CHRISMEN`) figura `offline` en la API de GitHub. Se esperó más de 90 minutos (el brief fijaba 25). Aunque arrancara, el job fallaría igual en «Verificar etapas previas»: `academico` e `imagen-identidad` están en `failure` |

Es el mismo caso que ya anotó el [checklist del CI](checklist_ci.md): el runner propio apagado deja `quality-pr` en cola.

## 4. Trivy

Job `escanear` de [ci-imagen.yml](../../.github/workflows/ci-imagen.yml), una vez por imagen. Trivy 0.76.1 (binario con checksum), `--scanners vuln --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1`. **Solo cuenta HIGH y CRITICAL que ya tienen versión corregida**: lo demás no aparece en el CI. Por eso se agregó una pasada local con todas las severidades (sección 4.3).

### 4.1 CI, `dc1d5cc` (run 49911735553, 16/12)

| Imagen | Base | Paquetes del sistema | Vulnerabilidades HIGH/CRITICAL corregibles | Resultado | SBOM |
|---|---|---|---|---|---|
| ms-identidad | Alpine 3.24.4 | 73 | 0 (sistema 0, `app.jar` 0) | ✅ | `sbom-ms-identidad`: 154 componentes |
| ms-academico | Alpine 3.25.1 | 19 | 0 (286 destinos analizados, todos en 0) | ✅ | `sbom-ms-academico`: 305 componentes |
| ms-notificaciones | Alpine 3.24.4 | 38 | 0 (28 destinos analizados, todos en 0) | ✅ | `sbom-ms-notificaciones`: 66 componentes |
| pwa | Alpine 3.24.4 | 18 | 0 | ✅ | `sbom-pwa`: 19 componentes |

Los jobs: [ms-identidad](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/49911735553/job/153827685948) · [ms-academico](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/49911735553/job/153827686279) · [ms-notificaciones](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/49911735553/job/153827068176) · [pwa](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/49911735553/job/153827705979).

Con las 4 imágenes en verde, el job `publicar` de cada una subió la imagen escaneada a GHCR (etiquetas `sha-dc1d5cc` y `dev`).

**SBOM publicados.** Cada `escanear` genera un SBOM CycloneDX con Trivy y lo guarda como artefacto `sbom-<imagen>` durante 30 días (los del run 49911735553 vencen el 15/01/2027). Se descargaron y son CycloneDX 1.7 con los componentes de la tabla (uno de ellos es el sistema operativo). Los artefactos también existen en el run del PR #302.

### 4.2 CI, PR #302 (run 51354212584, 23/12)

| Imagen | Resultado | Detalle |
|---|---|---|
| ms-identidad | ❌ **falla** | 2 CRITICAL con corrección, ambas en `app/app.jar`. Ver abajo |
| ms-notificaciones | ✅ 0 | [job](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/51354212584/job/158658106079) |
| pwa | ✅ 0 | [job](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/51354212584/job/158669237490) |
| ms-academico | ➖ omitida | `imagen-academico` depende del job `academico`, que falló por `npm audit` (sección 5) |

Las 2 CRITICAL de ms-identidad ([log](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/51354212584/job/158659244600)):

| Librería | CVE | Severidad | Versión instalada | Corregida en |
|---|---|---|---|---|
| `org.apache.tomcat.embed:tomcat-embed-core` | CVE-2026-118028 (RewriteValve: las reglas `[F]`/`[G]`/`[R]` no detienen el procesamiento) | CRITICAL | 11.0.27 | 11.0.29, 10.1.62, 9.0.124 |
| `org.springframework.boot:spring-boot-security` | CVE-2026-59414 (posible bypass de autorización por normalización de rutas distinta) | CRITICAL | 4.1.2 | 4.0.10, 4.1.3 |

Estas dos las corrige el PR #305 (ver H-01). El código no cambió entre el 16/12 y hoy en ms-identidad: la imagen de `dc1d5cc` pasó limpia y esta no, porque los advisories son posteriores. `pom.xml` usa `spring-boot-starter-parent` 4.1.2. Dependency-Check (CVSS 7) **no** detectó estas dos en el mismo run: es un caso donde Trivy ve más que la NVD.

### 4.3 Pasada local con todas las severidades (23/12)

Trivy 0.77.0 (`aquasec/trivy:latest`, solo `--scanners vuln`) sobre las 4 imágenes del stack local. Ejecución de esta tarea, **no del CI**. Las imágenes locales son de otra construcción que las del CI: ms-identidad y ms-notificaciones vienen de capas en caché del 17/12 (sus paquetes de Alpine son más viejos) y ms-academico y pwa se reconstruyeron hoy.

| Imagen local | CRITICAL | HIGH | MEDIUM | LOW | Sin clasificar | Total | Con corrección |
|---|---|---|---|---|---|---|---|
| ms-identidad | 2 | 3 | 3 | 3 | 0 | 11 | 11 |
| ms-academico | 0 | 5 | 3 | 3 | 0 | 11 | 11 |
| ms-notificaciones | 0 | 3 | 8 | 4 | 1 | 16 | 16 |
| pwa | 0 | 3 | 3 | 3 | 0 | 9 | 9 |

- Todas las vulnerabilidades encontradas tienen versión corregida. Ninguna queda sin corrección, así que el criterio `--ignore-unfixed` del CI no esconde nada hoy.
- Las 3 HIGH de Alpine en las 4 imágenes son un solo CVE, CVE-2026-124747, repartido en 3 paquetes (`busybox`, `busybox-binsh`, `ssl_client`). Se corrige subiendo busybox a `1.37.0-r35` (Alpine 3.24) o `1.38.0-r12` (Alpine 3.25). El CI de hoy no lo ve en ms-identidad, ms-notificaciones y pwa porque `docker build` de GitHub baja la base al día; solo aparece en las imágenes locales de capas viejas. Sobre ms-academico no hay cifra de CI hoy (omitida).
- ms-identidad: las 2 CRITICAL son las del CI (4.2).
- ms-academico: además de busybox, 2 HIGH de Node: `mysql2` 3.24.4 (CVE-2026-139877, corregida en 3.25.0) y `es-toolkit` 1.52.0 (CVE-2026-144776, corregida en 1.53.1). Son las mismas dependencias que `npm audit` marca en la sección 5.
- Los conteos de MEDIUM y LOW no se detallaron paquete por paquete en este informe.

## 5. Otros controles del CI

| Control | Run 49911735553 (`dc1d5cc`) | Run 51354212584 (PR #302) |
|---|---|---|
| Gitleaks 8.30.1 | ✅ 145 commits analizados, 4,43 MB, «no leaks found» | ✅ pasa ([job](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/51354212584/job/158657394779)) |
| Dependency-Check 13.0.0 (ms-identidad, `failBuildOnCVSS` 7) | ✅ `BUILD SUCCESS`; informe: 91 dependencias analizadas (44 únicas), 0 vulnerables, 0 encontradas, 0 suprimidas | ✅ `BUILD SUCCESS` ([job](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/51354212584/job/158657395428)) |
| `npm audit --omit=dev --audit-level=high` ms-academico | ✅ «found 0 vulnerabilities» | ❌ **5 high** (ver abajo) |
| `npm audit --omit=dev --audit-level=high` PWA | ✅ «found 0 vulnerabilities» | ➖ no se leyó el log del paso; el job `web / pwa` terminó en verde |
| `pip-audit` ms-notificaciones (2.10.1) | ✅ «No known vulnerabilities found» | ➖ no se leyó el log del paso; el job `notificaciones / ms-notificaciones` terminó en verde |

Notas:

- Dependency-Check avisa de que el analizador Sonatype OSS Index está desactivado por falta de credenciales (requiere token). Se apoya solo en los archivos públicos de la NVD, que no incluyen advisories nuevos de inmediato; el caso de Tomcat y Spring Boot de la sección 4.2 lo confirma.
- El análisis de ms-academico en el PR #302 tuvo las pruebas en verde (53 archivos, 2982 pasan, 293 omitidas, líneas 94,5 %) y falló solo en `npm audit` ([log](https://github.com/SB-Solutions-EC/AulaConecta/actions/runs/51354212584/job/158657395580)).
- Las 5 vulnerabilidades high de `npm audit` en ms-academico son: `es-toolkit` >=1.26.0 <1.53.1 (GHSA-mc5p-3gj7-h877, ejecución de código en `compat.template`), que llega por `@nestjs/config` y `@nestjs/swagger`; y `mysql2` <=3.24.6 (GHSA-f763-mv98-7rv9, inyección SQL con el modo `NO_BACKSLASH_ESCAPES`), que llega por `prisma`. La salida de `npm audit` indica que `es-toolkit` se arregla con `npm audit fix`, y que `mysql2` solo con `npm audit fix --force`, que instalaría `prisma@8.0.1` (cambio incompatible).

## 6. OWASP ZAP

**El CI no tiene ningún job de ZAP; esta es su primera ejecución.** Se hizo en local, en modo baseline (pasivo).

### 6.1 Configuración

| Dato | Valor |
|---|---|
| Fecha | 23/12/2026, entre 15:30 y 15:55 UTC |
| Imagen y versión | `ghcr.io/zaproxy/zaproxy:stable` · ZAP **2.17.1** · digest `sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c` |
| Comando | `zap-baseline.py -t <URL> -m 5 -I -J <json> -r <html> -w <md>` (la PWA con `-j`, el spider AJAX). Una invocación por URL base |
| Objetivos | `https://host.docker.internal/` (PWA), `/health`, `/api/identidad/health`, `/api/notificaciones/health` y `/api/academico/health`. `host.docker.internal` apunta al gateway Traefik del equipo, que escucha en el 443 |
| Enrutamiento | Las rutas de [dinamico.yml](../../infra/traefik/dinamico.yml) no filtran por `Host`; solo por ruta (`/api/<servicio>` con prioridad 20, `/` hacia la PWA con prioridad 1). Cualquier `Host` llega al mismo sitio. El certificado es autofirmado y ZAP lo acepta |
| Estado previo | `/health`, `/api/identidad/health`, `/api/notificaciones/health` y `/api/academico/health` respondían `{"status":"UP"}` antes de empezar |
| Reglas | Las 68 reglas pasivas del baseline: 61 sin hallazgo y 7 con aviso en cada una de las 5 corridas. 0 `FAIL` |

### 6.2 Alcance real

Las alertas citan 15 URL distintas, todas del mismo origen: `/`, `/health`, `/api`, `/api/identidad`, `/api/identidad/health`, `/api/academico`, `/api/academico/health`, `/api/notificaciones`, `/api/notificaciones/health`, `/robots.txt`, `/sitemap.xml`, `/favicon.ico`, `/manifest.webmanifest` y los dos recursos de la PWA (`/assets/index-DtOndZR1.js` y `/assets/index-BZLON_gf.css`). El baseline solo lista las URL con hallazgo, así que puede haber visitado más.

Los endpoints protegidos no se evaluaron autenticados. Comprobaciones con `curl` sobre las rutas que ZAP tocó:

| Ruta | Respuesta | Qué significa |
|---|---|---|
| `/api/identidad` | 401 | Protegida: exige token |
| `/api/academico`, `/api/notificaciones` | 404 JSON | No hay recurso en la raíz del servicio |
| `/api`, `/robots.txt`, `/sitemap.xml` | 200 con HTML | Las atiende la PWA con el reemplazo de rutas desconocidas por `index.html` (`try_files ... /index.html` en [nginx.conf](../../apps/pwa/nginx.conf)) |

### 6.3 Alertas por riesgo

Las 5 corridas dan la misma lista (el spider de cada una pasa por `/`, `/robots.txt` y `/sitemap.xml`, y por eso las alertas se repiten). La tabla cuenta URL distintas en el conjunto de las 5 corridas.

| Riesgo | Alerta | Regla | URL distintas | Valoración |
|---|---|---|---|---|
| Alto | Ninguna | n/a | 0 | n/a |
| **Medio** | Content Security Policy (CSP) Header Not Set | 10038 | 5 | **Real, a corregir.** Ninguna respuesta lleva `Content-Security-Policy`. Lo que ya está: HSTS, `nosniff`, `X-Frame-Options: DENY` y `Referrer-Policy: no-referrer` (Traefik) |
| Bajo | Permissions Policy Header Not Set | 10063 | 6 | Real, a corregir (poco esfuerzo) |
| Bajo | Server Leaks Version Information via "Server" HTTP Response Header Field | 10036 | 7 | Real, a corregir: el contenedor de la PWA responde `Server: nginx/1.30.9` |
| Bajo | Cross-Origin-Resource-Policy Header Missing or Invalid | 90004 | 10 | Real, a corregir con una cabecera (cuidado con recursos que cargue otra origen) |
| Bajo | Cross-Origin-Opener-Policy Header Missing or Invalid | 90004 | 4 | Real, a corregir con una cabecera |
| Bajo | Cross-Origin-Embedder-Policy Header Missing or Invalid | 90004 | 4 | Aceptable por ahora: `require-corp` puede romper recursos de terceros y no hay una necesidad de aislamiento que lo justifique; revisar al decidir |
| Informativa | Modern Web Application | 10109 | 5 | Informativa: confirma que es una SPA; el spider tradicional ve poco |
| Informativa | Storable and Cacheable Content | 10049 | 11 | Aceptable en local; revisar la caché de `index.html` y de las respuestas JSON |
| Informativa | Non-Storable Content | 10049 | 2 | Correcta: las respuestas de ms-identidad llevan `Cache-Control: no-store` |
| Informativa | Re-examine Cache-control Directives | 10015 | 7 | Aceptable en local; mismo punto que la caché |

Total por riesgo (alertas por nombre, sin repetir entre corridas): **0 altas · 1 media · 5 bajas · 4 informativas**.

### 6.4 Correcciones propuestas

No se implementan aquí. Las propuestas se probarían antes con la PWA, porque una CSP mal escrita rompe pantallas.

| Alerta | Componente | Corrección propuesta |
|---|---|---|
| CSP no definida (media) | [dinamico.yml](../../infra/traefik/dinamico.yml), middleware `cabeceras-seguridad` | Agregar `contentSecurityPolicy` (opción del middleware `headers` de Traefik). Punto de partida: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`. El `index.html` construido no tiene scripts en línea, pero 6 componentes de la PWA usan `style=`: probablemente haga falta `style-src-attr 'unsafe-inline'` (o `style-src 'self' 'unsafe-inline'`) hasta quitarlos. Primero con `contentSecurityPolicyReportOnly`, después en firme |
| Permissions-Policy no definida | Mismo middleware | `permissionsPolicy` con las funciones que la PWA no usa desactivadas (por ejemplo `camera=(), microphone=(), geolocation=()`); quitar de la lista las que sí use |
| Cross-Origin-Opener-Policy / Resource-Policy | Mismo middleware | `customResponseHeaders` con `Cross-Origin-Opener-Policy: same-origin` y `Cross-Origin-Resource-Policy: same-origin` |
| Cross-Origin-Embedder-Policy | Mismo middleware | No agregarla ahora (aceptado, ver tabla); retomarla solo si se necesita aislamiento de origen cruzado |
| `Server: nginx/1.30.9` | [nginx.conf](../../apps/pwa/nginx.conf) | `server_tokens off;` dentro de `http`. Alternativa en Traefik: `customResponseHeaders: Server: ""` (un valor vacío quita la cabecera) |
| Caché de `index.html` (informativa) | [nginx.conf](../../apps/pwa/nginx.conf) | Opcional: `Cache-Control: no-cache` para `index.html` y `immutable` para `/assets/` (los nombres llevan hash) |

Falsos positivos: no se identificó ninguno. Todas las alertas corresponden a cabeceras que de verdad faltan en las respuestas.

### 6.5 Límites del escaneo

- **Pasivo:** baseline solo observa tráfico; no ataca. No hay escaneo activo, así que no prueba inyección SQL, XSS reflejado, fuerza bruta ni control de acceso. La ausencia de alertas altas **no** significa ausencia de vulnerabilidades.
- **Sin sesión:** no se inició sesión. Todo lo que está detrás del JWT (planificaciones, calificaciones, calendario, revisión) quedó sin evaluar; solo se vieron las respuestas públicas y los 401.
- **Solo ambiente local:** el stack corre en el equipo del responsable, con datos ficticios. El ambiente `test` no se escaneó. El informe del sprint 6 había previsto ZAP sobre `test`; sigue pendiente.
- **Versión del stack:** compose del commit `773d90d` (rama `fix/ci-pipeline-dev`). Imágenes: pwa `15ed522cdfba` y ms-academico `e40344941b40` (construidas el 23/12), ms-identidad `8ce20be4c272` y ms-notificaciones `b06cc0bc2d1f` (capas del 17/12; esta reconstrucción las reutilizó de la caché de Docker, y entre `dc1d5cc` y `773d90d` no hay diferencias en `services/ms-identidad`). Sin Prometheus, Grafana, RabbitMQ ni PostgreSQL como objetivo.
- **Una sola corrida:** no se repitió; los resultados no se contrastaron entre ejecuciones. Además, el primer intento falló por resolución del nombre `host.docker.internal` dentro del contenedor y se repitió añadiendo `--add-host host.docker.internal:host-gateway`; los reportes de este informe son del segundo intento.
- **Cobertura del spider:** el spider tradicional ve pocas URL de una SPA; en la PWA se usó además el spider AJAX, pero sin sesión no llega a las pantallas internas. Las API no se recorrieron con su contrato OpenAPI (`openapi/ms-academico.yaml`).
- **Cabeceras de los recursos de la PWA:** ZAP las reporta con el `Host` `host.docker.internal`; en producción el dominio será otro.
- Las salidas crudas (JSON, HTML y Markdown de cada corrida y de Trivy local) quedaron en una carpeta temporal fuera del repositorio. Si el equipo las quiere como evidencia versionada, hay que copiarlas a `docs/seguridad/evidencia/`.

## 7. Hallazgos abiertos y decisiones

| ID | Descripción | Severidad | Estado | Responsable sugerido | Fecha propuesta |
|---|---|---|---|---|---|
| H-01 | ms-identidad: `tomcat-embed-core` 11.0.27 (CVE-2026-118028) y `spring-boot-security` 4.1.2 (CVE-2026-59414), ambas CRITICAL y con corrección. Bloquean `imagen-identidad` del PR #302. Spring Boot 4.1.3 corrige `spring-boot-security` pero sigue gestionando Tomcat 11.0.27, así que además se fija `tomcat.version` 11.0.30. Corregido en el PR #305; la imagen reconstruida ya no muestra vulnerabilidades de Java con Trivy local | Crítica | Corregido en el PR #305, pendiente de fusión | Abner (DevSecOps/CI) | 24/12/2026 |
| H-02 | ms-academico: 5 vulnerabilidades high en `npm audit` (`es-toolkit` por `@nestjs/config` y `@nestjs/swagger`; `mysql2` por `prisma`). Bloquea `academico` y deja sin escanear `imagen-academico`. Corregido en el PR #305 (`@nestjs/config` 12.1.2, `@nestjs/swagger` 12.2.0 y `overrides` de `mysql2`, sin saltar a Prisma 8); `npm audit` local: 0 vulnerabilidades | Alta | Corregido en el PR #305, pendiente de fusión | Abner (DevSecOps/CI) | 24/12/2026 |
| H-03 | `dev` sin CI verde desde los merges #297 y #298 (contrato OpenAPI con CRLF, e2e `@sprint7` sin sesión). Corregido en el PR #302, que falta fusionar; para quedar en verde necesita también el PR #305 (H-01 y H-02) | Alta | Corregido en el PR #302, pendiente de fusión | Abner (DevSecOps/CI) | 24/12/2026 |
| H-04 | SonarQube sin resultado para `f2f46d7` ni para el PR #302: el runner propio `CHRISMEN` está apagado y el scanner no deja las condiciones del gate en el log | Media | Resuelto el 25/12: SonarQube Cloud en un runner de GitHub (resultado público, sin runner propio) | Abner (DevSecOps/CI) | 30/12/2026 |
| H-05 | Falta `Content-Security-Policy` en el gateway y la PWA (ZAP, regla 10038) | Media | Abierto | Abner (Traefik), Mateo Bonifaz (probar la PWA) | 08/01/2027 |
| H-06 | Falta `Permissions-Policy` y las cabeceras `Cross-Origin-Opener-Policy` y `Cross-Origin-Resource-Policy` (ZAP, reglas 10063 y 90004) | Baja | Abierto | Abner (Traefik) | 08/01/2027 |
| H-07 | La PWA anuncia la versión de nginx en `Server` (ZAP, regla 10036) | Baja | Abierto | Mateo Bonifaz (frontend) | 08/01/2027 |
| H-08 | `Cross-Origin-Embedder-Policy` sin definir (ZAP, regla 90004) | Baja | Aceptado: `require-corp` puede romper recursos externos y hoy no hay necesidad de aislamiento | Abner (DevSecOps/CI) | Revisar en el sprint 9 |
| H-09 | Imágenes locales con capas viejas de Alpine (busybox `r34` en 3 de ellas, `r10` en ms-academico; CVE-2026-124747, HIGH con corrección). El CI no lo reporta porque construye con la base al día | Baja | Aceptado para el ambiente local; reconstruir con `docker compose build --pull` antes de la demostración | Abner (DevSecOps/CI) | 24/12/2026 |
| H-10 | Rutas desconocidas (`/api`, `/robots.txt`, `/sitemap.xml`) devuelven 200 con el `index.html` de la PWA | Informativa | Abierto: decidir si `/api/*` sin servicio debería dar 404 JSON | Mateo Bonifaz (frontend) | 15/01/2027 |

Los hallazgos del [checklist del CI](checklist_ci.md) (runner con cuenta de Administrador, `dev` sin exigir el CI, `sha_pinning_required`) siguen abiertos y no se repiten aquí; el log de `quality-pr` confirma que el runner ejecuta el scanner desde `C:\Users\Administrador`.

## 8. Acciones para el sprint 8

| # | Acción | Responsable | Criterio de terminado |
|---|---|---|---|
| A-1 | Fusionar los PR #305 (H-01 y H-02) y #302 (H-03) y comprobar el pipeline completo en verde | Abner, con revisión de Christian Acuña (toca su servicio) | `dev` con run verde, incluidos `imagen-identidad` y `academico` |
| A-2 | Hacer verificable SonarQube: dejar en el log la URL del gate y los valores de sus condiciones (API `api/qualitygates/project_status`), o guardar ese JSON como artefacto del job. Registrar quién mantiene encendido el runner `CHRISMEN` | Abner | El informe de seguridad del sprint 8 cita condiciones y valores del gate, no solo `PASSED` |
| A-3 | Agregar a `ci.yml` un job `zap-baseline` en `ubuntu-latest`: levantar `infra/docker-compose.yml` (como el job de integración), esperar los `/health` y ejecutar `zap-baseline.py` pasivo con la imagen fijada por digest. Publicar el HTML/JSON como artefacto y empezar con `-I` (informativo), sin bloquear. Cada corrida de esta tarea tardó unos 4 a 5 minutos por URL base | Abner | Job en `dev`, artefacto `zap-baseline` en cada run |
| A-4 | Implementar las cabeceras de la sección 6.4 (CSP en modo solo reporte, `Permissions-Policy`, COOP y CORP, `server_tokens off`) y repetir el baseline | Abner, Mateo Bonifaz | ZAP sin la alerta media; 0 `FAIL` |
| A-5 | Ejecutar ZAP sobre el ambiente `test` con una sesión de cada rol (contexto autenticado, pasivo) y sumar el contrato OpenAPI de ms-academico como origen de URL; el escaneo activo, solo si el equipo lo aprueba por escrito | Abner | Informe con las pantallas y los endpoints de RF-09 a RF-16 evaluados con sesión |
