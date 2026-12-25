#!/usr/bin/env node
// Resumen en Markdown del almacenamiento local cifrado (RNF-01, T1230-A) para el resumen del job de la PWA.
// Lee el reporte JSON de Vitest (cifrado, descifrado y borrado) y el de Playwright (revisión de IndexedDB, @sprint9).
// Solo informa: el job ya falla por sí mismo si alguna prueba falla.
//
// Uso: node .github/scripts/resumen_almacenamiento_cifrado.js <reporte-vitest.json> <reporte-sprint9.json>

const fs = require('node:fs');

const [rutaVitest, rutaPlaywright] = process.argv.slice(2);
const GRUPOS = [
  'Almacén local cifrado (AES-GCM)',
  'borrarDatosLocales',
  'prepararAlmacenamientoDeCuenta (cambio de cuenta)',
  'Borrado de datos locales al cerrar sesión (RNF-01)',
];
const ICONO = { passed: '✅', failed: '❌', skipped: '⏭️', pending: '⏭️', todo: '⏭️' };
const iconoPlaywright = { expected: ICONO.passed, flaky: '⚠️', unexpected: ICONO.failed, skipped: ICONO.skipped };

function leer(ruta) {
  try {
    return JSON.parse(fs.readFileSync(ruta, 'utf8'));
  } catch {
    return null;
  }
}

const pruebasDePlaywright = (reporte) => {
  const recoger = (suite) => [
    ...(suite.specs ?? []).flatMap((spec) =>
      spec.tests.map((t) => ({ titulo: spec.title, estado: t.status, ms: t.results.at(-1)?.duration ?? 0 })),
    ),
    ...(suite.suites ?? []).flatMap(recoger),
  ];
  return reporte.suites.flatMap(recoger);
};

const lineas = ['## Almacenamiento local cifrado (RNF-01)', ''];

const vitest = rutaVitest && leer(rutaVitest);
if (vitest) {
  const pruebas = vitest.testResults
    .flatMap((archivo) => archivo.assertionResults)
    .filter((p) => GRUPOS.includes(p.ancestorTitles[0]));
  lineas.push(
    'AES-GCM de 256 bits con clave no extraíble, IV nuevo por escritura y borrado de todo al cerrar sesión.',
    '',
    '| Grupo | Prueba | Resultado |',
    '|---|---|---|',
    ...pruebas.map((p) => `| ${p.ancestorTitles[0]} | ${p.title} | ${ICONO[p.status] ?? p.status} |`),
    '',
    `**${pruebas.filter((p) => p.status === 'passed').length} de ${pruebas.length}** pruebas unitarias pasaron (Vitest).`,
  );
} else {
  lineas.push('Sin reporte de Vitest: las pruebas unitarias no se ejecutaron o no generaron resultados.');
}

const playwright = rutaPlaywright && leer(rutaPlaywright);
lineas.push('', '### Revisión de IndexedDB en Chromium (Playwright, @sprint9)', '');
if (playwright) {
  lineas.push(
    '| Prueba | Resultado | Duración |',
    '|---|---|---|',
    ...pruebasDePlaywright(playwright).map(
      (p) => `| ${p.titulo} | ${iconoPlaywright[p.estado] ?? p.estado} | ${(p.ms / 1000).toFixed(1)} s |`,
    ),
  );
} else {
  lineas.push('Sin reporte de Playwright: la etapa e2e no generó resultados.');
}

process.stdout.write(`${lineas.join('\n')}\n`);
