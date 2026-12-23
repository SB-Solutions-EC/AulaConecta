#!/usr/bin/env node
// Resumen en Markdown de las pruebas de pytest de uno o más archivos, para el resumen del job de GitHub Actions.
// Uso: node .github/scripts/resumen_pytest.js <reporte-junit.xml> "<título>" "<explicación>" <archivo_de_prueba.py>...
// Lee el XML de `pytest --junitxml`. Si el reporte no existe, lo dice en vez de fallar.
const fs = require('fs');

const [, , ruta, titulo, explicacion, ...archivos] = process.argv;
if (!ruta || !titulo || archivos.length === 0) {
  console.error('Uso: resumen_pytest.js <junit.xml> "<título>" "<explicación>" <archivo.py>...');
  process.exit(2);
}

const ICONO = { pasó: '✅', falló: '❌', omitida: '⏭️' };
// pytest escribe los ids con tildes como \xe1 o \u00e1
const escapes = (texto) => texto.replace(/\\(?:x([0-9a-f]{2})|u([0-9a-f]{4}))/gi, (_, a, b) => String.fromCharCode(parseInt(a ?? b, 16)));
const decodificar = (texto) =>
  escapes(texto).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function leerCasos(xml) {
  const casos = [];
  const patron = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
  for (const [, atributos, , cuerpo = ''] of xml.matchAll(patron)) {
    const clase = /classname="([^"]*)"/.exec(atributos)?.[1] ?? '';
    const nombre = decodificar(/\bname="([^"]*)"/.exec(atributos)?.[1] ?? '');
    const segundos = Number(/time="([^"]*)"/.exec(atributos)?.[1] ?? 0);
    const resultado = /<(failure|error)\b/.test(cuerpo) ? 'falló' : /<skipped\b/.test(cuerpo) ? 'omitida' : 'pasó';
    casos.push({ modulo: clase.split('.').pop(), nombre, segundos, resultado });
  }
  return casos;
}

// test_un_evento_se_procesa[caso] -> "un evento se procesa [caso]"
// Se escapan los caracteres que rompen la tabla de Markdown o abren HTML
const escapar = (texto) => texto.replace(/[|<>&`]/g, (caracter) => `\\${caracter}`);
const legible = (nombre) => escapar(nombre.replace(/^test_/, '').replace(/_/g, ' ').replace(/\[/, ' ['));

const salida = [`## ${titulo}`, ''];
if (!fs.existsSync(ruta)) {
  salida.push(`Sin reporte de pytest en \`${ruta}\`: las pruebas no llegaron a ejecutarse.`);
} else {
  const modulos = archivos.map((a) => a.replace(/\.py$/, '').split('/').pop());
  const casos = leerCasos(fs.readFileSync(ruta, 'utf8')).filter((c) => modulos.includes(c.modulo));
  const pasaron = casos.filter((c) => c.resultado === 'pasó').length;
  const omitidas = casos.filter((c) => c.resultado === 'omitida').length;
  salida.push(explicacion, '');
  if (casos.length === 0) {
    salida.push('⚠️ No se encontró ninguna prueba de estos archivos en el reporte.');
  } else {
    salida.push(`**${pasaron} de ${casos.length}** pruebas pasaron${omitidas ? ` (${omitidas} omitidas)` : ''}.`, '');
    salida.push('| Prueba | Archivo | Resultado |', '|---|---|---|');
    for (const c of casos) salida.push(`| ${legible(c.nombre)} | \`${c.modulo}.py\` | ${ICONO[c.resultado]} ${c.resultado} |`);
  }
}
console.log(salida.join('\n'));
