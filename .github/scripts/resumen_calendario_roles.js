#!/usr/bin/env node
// Resumen en Markdown del acceso al calendario por rol (RF-16, T1217-A) para el resumen del job de la PWA.
// Lee el reporte JSON de Vitest (pruebas por rol del menú y de la guarda de ruta) y el de Playwright (e2e @sprint7).
// Solo informa: el job ya falla por sí mismo si alguna prueba falla.
//
// Uso: node .github/scripts/resumen_calendario_roles.js <reporte-vitest.json> <reporte-sprint7.json>

const fs = require('node:fs');

const [rutaVitest, rutaPlaywright] = process.argv.slice(2);
const GRUPO = 'Acceso al calendario por rol (RF-16)';
const ICONO = { passed: '✅', failed: '❌', skipped: '⏭️', pending: '⏭️', todo: '⏭️' };

function leer(ruta) {
  try {
    return JSON.parse(fs.readFileSync(ruta, 'utf8'));
  } catch {
    return null;
  }
}

/** Todas las pruebas de Vitest cuyo grupo es el del calendario, con su subgrupo (menú o guarda). */
function pruebasDeVitest(reporte) {
  return reporte.testResults
    .flatMap((archivo) => archivo.assertionResults)
    .filter((p) => p.ancestorTitles[0] === GRUPO)
    .map((p) => ({ subgrupo: p.ancestorTitles[1], rol: p.title, estado: p.status }));
}

/** Pruebas de Playwright de cualquier nivel de describe. */
function pruebasDePlaywright(reporte) {
  const recoger = (suite) => [
    ...(suite.specs ?? []).flatMap((spec) =>
      spec.tests.map((t) => {
        const resultado = t.results.at(-1);
        return { titulo: spec.title, archivo: spec.file, estado: t.status, ms: resultado?.duration ?? 0 };
      }),
    ),
    ...(suite.suites ?? []).flatMap(recoger),
  ];
  return reporte.suites.flatMap(recoger);
}

const iconoPlaywright = { expected: ICONO.passed, flaky: '⚠️', unexpected: ICONO.failed, skipped: ICONO.skipped };
const lineas = [`## ${GRUPO}`, ''];

const vitest = rutaVitest && leer(rutaVitest);
if (vitest) {
  const pruebas = pruebasDeVitest(vitest);
  const roles = [...new Set(pruebas.map((p) => p.rol))];
  const celda = (rol, subgrupo) => {
    const p = pruebas.find((x) => x.rol === rol && x.subgrupo === subgrupo);
    return p ? ICONO[p.estado] ?? p.estado : '—';
  };
  lineas.push(
    'Cada rol debe ver el calendario solo donde le corresponde: «Mi tablero» (estudiante y representante) y «Horario» (estudiante).',
    '',
    '| Rol | Menú | Guarda de la ruta |',
    '|---|---|---|',
    ...roles.map((rol) => `| \`${rol}\` | ${celda(rol, 'menú')} | ${celda(rol, 'guarda de la ruta')} |`),
    '',
    `**${pruebas.filter((p) => p.estado === 'passed').length} de ${pruebas.length}** pruebas por rol pasaron (Vitest).`,
  );
} else {
  lineas.push('Sin reporte de Vitest: las pruebas por rol no se ejecutaron o no generaron resultados.');
}

const playwright = rutaPlaywright && leer(rutaPlaywright);
lineas.push('', '### Pruebas e2e del sprint 7 (Playwright)', '');
if (playwright) {
  const pruebas = pruebasDePlaywright(playwright);
  lineas.push(
    '| Prueba | Archivo | Resultado | Duración |',
    '|---|---|---|---|',
    ...pruebas.map((p) => `| ${p.titulo} | \`${p.archivo}\` | ${iconoPlaywright[p.estado] ?? p.estado} | ${(p.ms / 1000).toFixed(1)} s |`),
  );
} else {
  lineas.push('Sin reporte de Playwright: la etapa e2e no generó resultados.');
}

process.stdout.write(`${lineas.join('\n')}\n`);
