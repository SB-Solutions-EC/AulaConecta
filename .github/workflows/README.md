# Workflows de GitHub Actions

| Workflow | Etapas | Desde |
|---|---|---|
| `ci.yml` | Gitleaks · llama a cada servicio · validación del repositorio · SonarQube Cloud multilenguaje · avisos en Telegram | `dev`, `test`, `main` y sus PR |
| `ci-identidad.yml` | JUnit 5 · cobertura con JaCoCo · Dependency-Check (falla con CVSS 7 o mayor) | Lo llama `ci.yml` |
| `ci-academico.yml` | PostgreSQL de prueba: valida el esquema de Prisma, aplica las migraciones y falla si no coinciden con el esquema · verificación de tipos · Vitest con cobertura LCOV · compilación · `npm audit` (falla con HIGH o CRITICAL) | Lo llama `ci.yml` |
| `ci-notificaciones.yml` | PostgreSQL de prueba: `alembic upgrade head`, `alembic check` (falla si los modelos no coinciden con las migraciones) y `alembic downgrade base` · pytest con cobertura · `pip-audit` (falla con cualquier vulnerabilidad conocida) | Lo llama `ci.yml` |
| `ci-web.yml` | Lint y verificación de tipos (`tsc`) · Vitest con cobertura LCOV · compilación de la PWA (`vite build`) · `npm audit` | Lo llama `ci.yml` |
| `ci-imagen.yml` | Construcción · SBOM CycloneDX · Trivy (falla con HIGH o CRITICAL con corrección disponible) · publicación en GHCR | Lo llama `ci.yml` por cada servicio |

| Job | Dónde corre | Por qué |
|---|---|---|
| `gitleaks`, `ms-identidad`, `ms-academico`, `ms-notificaciones`, `pwa`, `imagen-*`, `telegram-*` | GitHub (`ubuntu-latest`) | Ejecutan código del PR: así no corre en una máquina del equipo (modelo de amenazas E-03) y no dependen de que ninguna máquina esté encendida |
| `quality-pr` | GitHub (`ubuntu-latest`) | SonarQube Cloud lo aloja SonarSource: el job solo envía el análisis y espera el quality gate. Ya no hay ningún runner propio |

Gitleaks se instala desde su release con checksum verificado porque la acción oficial exige licencia a las organizaciones. Las acciones están fijadas por SHA para evitar que un cambio en una etiqueta altere el pipeline (T-06). Dependency-Check usa los archivos públicos de la NVD, que no requieren clave, y los guarda en caché por día.

### Imágenes y Dockerfiles multietapa

Los 4 componentes cuentan con Dockerfiles multietapa y corren con usuarios sin privilegios:

- `services/ms-identidad/Dockerfile`: `maven:3.9.16-eclipse-temurin-21-alpine` → `eclipse-temurin:21-jre-alpine-3.24`
- `services/ms-academico/Dockerfile`: `node:24-alpine` → `node:24-alpine`, sin `npm` ni `corepack` en la imagen final
- `services/ms-notificaciones/Dockerfile`: `python:3.12-alpine3.24` → `python:3.12-alpine3.24`, sin `pip` en la imagen final
- `apps/pwa/Dockerfile`: `node:22-alpine3.21` → `alpine:3.24` con Nginx

En la imagen final solo queda lo necesario para ejecutar el servicio: los gestores de paquetes (`npm`, `pip`) traen dependencias propias con vulnerabilidades y no se usan en ejecución.

Las imágenes se publican en `ghcr.io/sb-solutions-ec/aulaconecta/<servicio>` con las etiquetas `sha-<commit>` y el nombre de la rama, solo en push a `dev`, `test` y `main`. En un PR se construyen y escanean, pero no se publican. El job `publicar` no hace checkout y sube la misma imagen que se escaneó, así que el código de un PR nunca corre con permiso de escritura. El SBOM queda como artefacto de la ejecución durante 30 días.

### Telegram

`notificar_telegram.sh` envía un único mensaje al iniciar la ejecución y lo edita al terminar cada grupo de etapas, con el estado, la duración y el enlace. Si no puede editarlo, envía uno nuevo.

### Sumar un servicio

1. Crea `ci-<servicio>.yml` con `workflow_call` y llámalo desde `ci.yml`.
2. Agrega en `ci.yml` un job `imagen-<servicio>` que llame a `ci-imagen.yml`, igual que `imagen-identidad`.
3. Agrega ambos a `needs` de `quality`, `notificar-pruebas` y `notificar-calidad`, y sus etapas al mensaje de Telegram.
4. Declara sus reportes en `sonar-project.properties`.
5. Agrega sus checks en [proteccion-main-test.json](../rulesets/proteccion-main-test.json) y aplícalo en GitHub.

El workflow no fusiona ramas automáticamente. El flujo manual es:

1. Ramas de trabajo por módulo o actividad → PR aprobado hacia `dev`.
2. Cierre del sprint: `dev` → `test` mediante PR aprobado.
3. Control o versión estable: `test` → `main` mediante PR aprobado.

`test` y `main` exigen `quality-pr`, `gitleaks`, las pruebas de cada componente (`identidad / ms-identidad`, `academico / ms-academico`, `notificaciones / ms-notificaciones`, `web / pwa`) y el escaneo de cada imagen (`imagen-<componente> / escanear`), además de una aprobación humana ([proteccion-main-test.json](../rulesets/proteccion-main-test.json)). El nombre del check es el del job, sin el prefijo `CI /` que muestra la interfaz. Los tokens van en GitHub Secrets (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `SONAR_TOKEN`, `SONAR_ORGANIZATION`, `SONAR_PROJECT_KEY`), nunca en el código.

### SonarQube Cloud

El plan gratuito (repositorio público) analiza la rama `main` y los pull requests, pero no `dev` ni `test`; por eso `quality-pr` corre en los PR (también hacia `dev`) y en los push a `main`, y se omite en los push a `dev` y `test`. Los PR desde forks no lo ejecutan porque no reciben los secretos.

Puesta en marcha (una vez, por el dueño de la organización de GitHub):

1. Entrar en <https://sonarcloud.io> con la cuenta de GitHub, importar la organización `SB-Solutions-EC` (instala la app de SonarQube Cloud) y crear el proyecto `AulaConecta`.
2. En *Administration → Analysis Method* **desactivar «Automatic Analysis»**: con análisis automático no se puede subir la cobertura que genera este CI.
3. En *My Account → Security* crear un token de análisis. La clave de la organización y la del proyecto están en *Information* del proyecto.
4. Guardar los tres valores como secretos del repositorio: `gh secret set SONAR_TOKEN`, `gh secret set SONAR_ORGANIZATION` y `gh secret set SONAR_PROJECT_KEY` (sin escribirlos en el terminal con el valor a la vista: `gh` los pide por entrada estándar). Borrar el secreto obsoleto: `gh secret delete SONAR_HOST_URL`.
5. Si la cuenta se creó en la región de EE. UU., cambiar `SONAR_HOST_URL` en el job `quality` de `ci.yml` por `https://sonarqube.us`.

El detalle de condiciones y problemas se consulta en SonarQube Cloud (enlace en el resumen del job) y como comentarios en el PR.
