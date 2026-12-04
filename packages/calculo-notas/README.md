# packages/calculo-notas: cálculo de notas compartido

Cálculo de notas idéntico al libro de calificaciones oficial del colegio (RF-17, RF-18, RNF-02). Es el mismo código en la PWA (cálculo inmediato y sin conexión) y en ms-academico (cálculo oficial al guardar).

| Regla | Fórmula del libro oficial |
|---|---|
| Aportes | Dos bloques de 5 aportes. Cada bloque se promedia y las celdas vacías no cuentan |
| Refuerzo académico (opcional) | Se promedia con el promedio general |
| Ponderación | `TRUNCAR(aportes × 0,70; 2) + TRUNCAR(proyecto × 0,15; 2) + TRUNCAR(examen × 0,15; 2)`, y el total también se trunca a 2 decimales. Los porcentajes (70/15/15) los cambia el administrador ([ver ponderaciones configurables](#ponderaciones-configurables-t1125-a-rnf-10)) |
| Escala cualitativa | A+ (10) · A- (≥ 9) · B+ (≥ 8) · B- (≥ 7) · C+ (≥ 6) · C- (≥ 5) · D+ (≥ 4) · D- (≥ 3) · E+ (≥ 2) · E- (< 2) |
| Estándares | DA (A) · AA (B) · PA (C) · NA (D y E). Refuerzo si el promedio general es menor que 7 |
| Comportamiento (RF-22) | Nueve indicadores en 4 escalas (10 · 8 · 6 · 2): nota = promedio truncado a 2 decimales y cualitativo A a E. Ver [la sección de comportamiento](#pruebas-hoja-de-comportamiento-t1124-a-rf-22) |

## Uso

```ts
import { calcularCalificacionInmediata } from '@aulaconecta/calculo-notas';

const { notaFinal, cualitativo } = calcularCalificacionInmediata({
  aportesBloque1: [8, 9, 8.5, 8.5, 9],
  aportesBloque2: [8, 8, 9, 8, 9],
  notaProyecto: 9,
  notaExamen: 8.5,
}); // 8.57, 'B+'
```

**En la PWA:** el alias `@aulaconecta/calculo-notas` está en `vite.config.ts` y `tsconfig.json`. La imagen Docker recibe el paquete como contexto adicional de BuildKit, sin ampliar su contexto a todo el repositorio:

```bash
docker build --build-context calculo-notas=packages/calculo-notas apps/pwa
```

`infra/docker-compose.yml` y el CI (`ci-imagen.yml`) ya lo pasan. Sin ese contexto, la construcción falla en el `COPY --from=calculo-notas`.

**En ms-academico (T1117-M):** como el servicio usa CommonJS, su `postinstall` copia los `.ts` de `src/` a `services/ms-academico/src/generado/` (`index.ts` queda como `calculo-notas.ts`; ignorado por git) y se compila junto con el servicio. Así no hay una segunda copia del código en el repositorio. La imagen recibe el paquete con el mismo contexto adicional: `docker build --build-context calculo-notas=packages/calculo-notas services/ms-academico`.

## Pruebas: hoja oficial anonimizada (T1117-A, indicador I-05)

| Archivo | Qué es |
|---|---|
| [casos/generar_casos.py](casos/generar_casos.py) | **Oráculo independiente**: reproduce las fórmulas del libro oficial con aritmética exacta de fracciones (Python, sin coma flotante) y no comparte código con `src/` |
| [casos/hoja-oficial-anonimizada.json](casos/hoja-oficial-anonimizada.json) | 151 filas: 4 cursos de 30 estudiantes con notas **generadas** (semilla fija) y 31 casos límite |
| [test/hoja-oficial.test.ts](test/hoja-oficial.test.ts) | Prueba parametrizada: cada fila es un caso, y se comparan las 12 columnas calculadas. Más la hoja de estándares de cada curso |
| [test/calculo.test.ts](test/calculo.test.ts) | Pruebas unitarias de cada función |

Los casos límite cubren:
- `8,2 × 0,70`, que en coma flotante da `5,7399…` y el libro trunca a `5,74`;
- promedios periódicos (`8,333…`), celdas vacías y bloques incompletos;
- el refuerzo, también sin aportes;
- filas sin proyecto o sin examen;
- cada umbral de la escala, justo en el umbral y una centésima por debajo.

Las notas **no se transcriben de las hojas reales**, se generan, como pide el criterio de anonimización ([datos_sensibles.md](../../docs/seguridad/datos_sensibles.md), sección 3). Los estudiantes solo tienen un código.

```bash
npm ci
npm test                        # 1099 pruebas
npm run test:cov                # cobertura: el mínimo es 100 % de líneas, ramas y funciones
npm run casos                   # regenera las hojas (notas, comportamiento, ponderaciones y valoración) desde sus oráculos
npm run casos:verificar         # falla si alguna hoja no coincide con su generador (lo corre el CI)
```

El job `calculo / calculo-notas` del CI ([ci-calculo.yml](../../.github/workflows/ci-calculo.yml)) publica en el resumen el indicador I-05 (casos que coinciden ÷ casos de la hoja) y guarda el reporte JUnit y JSON en el artefacto `calculo-resultados`.

## Pruebas: hoja de comportamiento (T1124-A, RF-22)

El comportamiento se evalúa con nueve indicadores (cuatro cognitivos y cinco sociales) en la escala Siempre, Frecuentemente, Ocasionalmente y Nunca. La función `calcularComportamiento` salió de la pantalla de la PWA (T1124-C) a este paquete para que ms-academico (T1124-M) use el mismo código y no una segunda copia (RNF-02).

| Archivo | Qué es |
|---|---|
| [casos/generar_casos_comportamiento.py](casos/generar_casos_comportamiento.py) | **Oráculo independiente** con fracciones exactas: promedio de los puntajes, `TRUNCAR(…; 2)` y cualitativo. No comparte código con `src/` |
| [casos/comportamiento-hoja-oficial.json](casos/comportamiento-hoja-oficial.json) | 140 filas: 4 cursos de 30 estudiantes con indicadores **generados** (semilla fija) y 20 casos límite |
| [test/comportamiento.test.ts](test/comportamiento.test.ts) | Cada fila es un caso (nota, cualitativo, etiqueta, descripción, indicadores completados). Más el resumen por cualitativo de cada curso y las propiedades de abajo |

Reglas que fija la prueba:

| Regla | Valor |
|---|---|
| Puntaje por escala | Siempre 10 · Frecuentemente 8 · Ocasionalmente 6 · Nunca 2 |
| Nota | Promedio de los indicadores marcados, **truncado** a 2 decimales (8,666… → 8,66, no 8,67) |
| Cualitativo | A (≥ 9) · B (≥ 7,5) · C (≥ 6) · D (≥ 4) · E (< 4), comparando la nota ya truncada |
| Evaluación oficial | Solo con los nueve indicadores. Con menos es una **vista previa** (`completo: false`): la PWA la muestra mientras el docente marca y el servidor no la guarda (RF-22: «indicadores incompletos → Incompleto») |

Además de la hoja, la prueba recorre **las 715 combinaciones posibles** de escalas (cuántos indicadores hay en cada una y cuántos faltan) contra aritmética de enteros, y comprueba que el orden en que se marcan no cambia el resultado. Un detalle que esta prueba hizo visible: sin la tolerancia de `1e-9` en la función, la coma flotante trunca mal algunas notas (`46 ÷ 5 = 9,2` daría `9,19`, y ese caso está en la hoja).

Los indicadores **no se transcriben de las hojas reales**, se generan (misma regla que las notas).

**Comprobación de la prueba.** Se debilitó la función de 12 maneras, una por vez, y todas hicieron fallar pruebas: redondear en vez de truncar (55), quitar la tolerancia de coma flotante (2), dividir entre 9 con indicadores sin marcar (7), cada corte del cualitativo (20, 15, 15 y 1), cambiar el puntaje de Frecuentemente (86) o de Nunca (79), dar por completa una evaluación de 8 indicadores (3), ignorar un indicador (145) y cambiar una descripción (40).

## Ponderaciones configurables (T1125-A, RNF-10)

RNF-10: el Administrador cambia una ponderación (o una escala, o un texto de comportamiento) sin modificar código y las notas del trimestre abierto se recalculan. Su escenario de medición es «cambiar 70/15/15 por 60/20/20». Para que eso sea posible, `calcularCalificacionInmediata(entrada, ponderaciones)` acepta las ponderaciones como segundo parámetro; si no se indican, usa las oficiales (`PONDERACIONES_OFICIALES`, 70/15/15), así que nada cambia para quien no las pase. `validarPonderaciones` es el validador que usan el servidor y la PWA: cada porcentaje de 0 a 100 con hasta 2 decimales y los tres suman exactamente 100 % (la suma se hace en centésimas, porque en coma flotante `18,08 + 0,07 + 81,85` da 99,99999999999999).

| Archivo | Qué es |
|---|---|
| [casos/generar_casos_ponderaciones.py](casos/generar_casos_ponderaciones.py) | Vuelve a calcular cada fila de la hoja oficial con otras ponderaciones, con el mismo oráculo de fracciones exactas de `generar_casos.py` (que ahora acepta las ponderaciones). Tiene `--verificar` |
| [casos/ponderaciones-hoja-oficial.json](casos/ponderaciones-hoja-oficial.json) | 5 escenarios (60/20/20, 50/25/25, 80/10/10, 100/0/0 y 33,33/33,33/33,34) por 143 filas: las que tienen proyecto y examen. Con 60/20/20 cambia la nota de 128 de las 143 filas y el cualitativo de 17 |
| [test/ponderaciones.test.ts](test/ponderaciones.test.ts) | Cada fila de cada escenario contra el oráculo; que sin indicar ponderaciones se usen las oficiales; que volver a 70/15/15 devuelva las notas de antes; y la validación (acepta y rechaza) |

**Comprobación de la prueba.** Se debilitó el cálculo y la validación de 10 maneras, una por vez, y todas hicieron fallar pruebas: ignorar la ponderación de los aportes (696) o del examen (712), usar la del examen en el proyecto (48), cambiar las ponderaciones por defecto (3), no exigir que sumen 100 (2), sumar en coma flotante (1), aceptar negativos (1), más de 100 (1), más de 2 decimales (1) o NaN e infinito (1).

La prueba del servidor (`services/ms-academico/test/seguridad/verificar-parametros.ts`) hace lo mismo por la API: el administrador cambia `ponderaciones_calificaciones` y las notas ya guardadas se recalculan.

## Valoración de logros (T1201-A, RF-24)

`calcularValoracionLogros(estudiantes)` arma el consolidado que el colegio presenta en la junta de curso, igual que el reporte trimestral validado por el vicerrector en el prototipo ([PRT-07](../../docs/prototipo/capturas/07_docente_valoracion.png)). Recibe un elemento por matriculado (nota final, si va a refuerzo y si está retirado) y devuelve:

| Columna del reporte | Regla |
|---|---|
| Dominan · Alcanzan · Iniciado · No iniciado | 9,00 a 10,00 · 7,00 a 8,99 · 4,01 a 6,99 · 0 a 4,00, según la nota final (`nivelDeLogro`) |
| Retirados o sin nota | Retirados del curso (aunque tengan nota) y matriculados sin nota final |
| % | Entero, redondeado desde ,5 hacia arriba: 3 de 8 = 37,5 % → 38 %; 1 de 8 → 13 %. Se calcula con enteros |
| Total | Todos los matriculados |
| N.º de refuerzo académico | Promedio general menor que 7, sin contar retirados |
| Promedio de asignatura | Promedio de las notas finales, truncado a 2 decimales; `null` si nadie tiene nota |
| Sin datos | RF-24: un curso sin notas genera el reporte vacío con aviso |

| Archivo | Qué es |
|---|---|
| [casos/generar_casos_valoracion.py](casos/generar_casos_valoracion.py) | **Oráculo independiente** con fracciones exactas. Tiene `--verificar` |
| [casos/valoracion-hoja-oficial.json](casos/valoracion-hoja-oficial.json) | 21 cursos: los 4 de la hoja oficial anonimizada (30 estudiantes cada uno); las **5 columnas del reporte validado** (1ro BGU «A» a 2do BGU «B»), cuyos porcentajes, refuerzo y promedio el oráculo comprueba contra lo que muestra la captura; y 12 casos límite (bordes de cada nivel, tercios, sextos y octavos, promedio periódico, retirados, curso sin notas y sin estudiantes) |
| [test/valoracion.test.ts](test/valoracion.test.ts) | Cada curso contra el oráculo; los 4 cursos de la hoja **desde sus aportes**, de punta a punta con `calcularCalificacionInmediata`; los bordes de nivel; que las cantidades sumen el total; y el porcentaje de cualquier cantidad de 1 a 40 estudiantes |

**Comprobación de la prueba.** Se debilitó el cálculo de 12 maneras, una por vez, y todas hicieron fallar pruebas: cada borde de nivel (9, 7,01 y 4,00, entre 2 y 9 pruebas), iniciado desde 5 como lo haría la letra del cualitativo (14), porcentaje truncado (15) o con redondeo bancario (5), promedio redondeado (12), retirados en su nivel (2) o en el promedio (1), no contar a los sin nota en el total (9), no avisar del curso sin notas (2) y contar el refuerzo por la nota final (9).

**Hallazgo: los estándares no usan los rangos oficiales.** `obtenerEstandarDesdeCualitativo` (hoja de estándares, RF-23) asigna el estándar por la letra del cualitativo: C → PA y D o E → NA. Como D+ empieza en 4,00, una nota de 4,01 a 4,99 queda en **NA**, mientras que el contrato (`ReporteEstandares`), la pantalla de parámetros y este reporte validado dicen que de 4,01 a 6,99 es **PA / Iniciado**. La valoración ya usa los rangos; la hoja de estándares hay que confirmarla con el colegio (T1117-M).

## Pendiente de validar con el colegio (T1117-M, T1124-M y T1201-M)

- **Promedio del curso en la hoja de estándares:** el código lo **trunca** a 2 decimales y el prototipo lo **redondeaba** al mostrarlo. Hay que confirmar la regla del colegio; mientras tanto la prueba compara los conteos, no ese promedio.
- **Comportamiento:** los puntajes por escala (10 · 8 · 6 · 2) y los cortes del cualitativo (9 · 7,5 · 6 · 4) salen de la implementación de la PWA (T1124-C); el documento del proyecto solo dice «nueve indicadores en escala Siempre, Frecuentemente, Ocasionalmente y Nunca». Si el colegio los cambia, hay que cambiarlos en `src/comportamiento.ts` y en `casos/generar_casos_comportamiento.py`; la prueba falla hasta que coincidan.
- **Estándar de una nota de 4,01 a 4,99:** la hoja de estándares la deja en NA (por la letra D+) y la valoración de logros en Iniciado (por el rango oficial). Ver el hallazgo de la sección de valoración.
- **Promedio de asignatura en la valoración:** se trunca, igual que el promedio del curso de la hoja de estándares; las 5 columnas del prototipo dan el mismo valor truncando o redondeando, así que no lo deciden.
- **Notas con más de 2 decimales:** la entrada acepta cualquier número de 0 a 10, pero el libro usa 1 o 2 decimales.
