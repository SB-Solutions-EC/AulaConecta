import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import JSZip from 'jszip';

// Planificación microcurricular (PUD) en Word (RF-15, T1216-M). Se rellena plantilla-pud.docx, que es el formato
// del colegio en blanco: membrete, logos, colores, anchos, principios DUA y bloque de firmas salen de ahí; aquí
// solo se escriben los datos en sus marcadores {{...}} y se repite la pareja de filas de cada semana.

export interface DatosPlanificacion {
  anioLectivo: string;
  docente: string;
  area: string;
  asignatura: string;
  curso: string;
  paralelo: string;
  unidad: number;
  titulo: string;
  informativos: Record<string, unknown>;
  semanas: { numero: number; inicio: string; fin: string; contenido: Record<string, unknown> }[];
  aprobadaEn: string | null;
}

const PLANTILLA = join(__dirname, 'plantilla-pud.docx');
const TRIMESTRES: Record<string, string> = { '1': 'PRIMER TRIMESTRE', '2': 'SEGUNDO TRIMESTRE', '3': 'TERCER TRIMESTRE' };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const FASES = [
  ['EXPERIENCIA', 'experiencia'],
  ['REFLEXIÓN', 'reflexion'],
  ['CONCEPTUALIZACIÓN', 'conceptualizacion'],
  ['APLICACIÓN', 'aplicacion'],
  ['ESTRATEGIAS DUA', 'estrategiasDua'],
] as const;

const texto = (valor: unknown): string => (typeof valor === 'string' || typeof valor === 'number' ? String(valor).trim() : '');
const fecha = (iso: string): string => iso.split('-').reverse().join('/');
const escapar = (valor: string): string => valor.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** «7 al 11 de septiembre del 2026», como encabeza el colegio cada bloque de semanas. */
function rango(inicio: string, fin: string): string {
  const [a1, m1, d1] = inicio.split('-').map(Number);
  const [a2, m2, d2] = fin.split('-').map(Number);
  const desde = a1 === a2 && m1 === m2 ? `${d1}` : `${d1} de ${MESES[m1 - 1]}${a1 === a2 ? '' : ` del ${a1}`}`;
  return `${desde} al ${d2} de ${MESES[m2 - 1]} del ${a2}`;
}

/** Escribe cada valor en su marcador; los saltos de línea siguen siendo saltos dentro de la celda. */
function rellenar(xml: string, valores: Record<string, string>): string {
  // En una sola pasada: un valor que contenga {{...}} queda como texto literal
  return xml.replace(/\{\{(\w+)\}\}/g, (_, marcador: string) =>
    escapar(valores[marcador] ?? '')
      .split(/\r?\n/)
      .join('</w:t><w:br/><w:t xml:space="preserve">'),
  );
}

/** El párrafo de las actividades se repite por cada línea, con el nombre de cada fase del ciclo ERCA en negrita. */
function actividades(fila: string, contenido: Record<string, unknown>): string {
  const modelo = /<w:p[ >](?:(?!<\/w:p>).)*\{\{actividades\}\}.*?<\/w:p>/s.exec(fila)![0];
  // Como en el original: las líneas de cada fase van con viñeta; los nombres de fase y las separaciones, sin ella
  const parrafo = (linea: string, negrita: boolean): string => {
    const sinNegrita = modelo.replace(/<w:b(Cs)?\/>/g, '');
    const conEstilo =
      negrita || !linea
        ? sinNegrita.replace(/<w:numPr>.*?<\/w:numPr>/s, '').replace(/<w:ind [^>]*\/>/, '').replace(/(?=<w:jc |<w:rPr>|<\/w:pPr>)/, '<w:ind w:left="0" w:firstLine="0"/>')
        : sinNegrita;
    const marcado = negrita
      ? conEstilo.replace(/(<w:r>(?:<w:rPr>)?)/, (r) => (r.endsWith('<w:rPr>') ? `${r}<w:b/>` : `${r}<w:rPr><w:b/></w:rPr>`))
      : conEstilo;
    return marcado.replace('{{actividades}}', () => escapar(linea));
  };
  const lineas = [
    ...(texto(contenido.tema) ? [parrafo(`TEMA: ${texto(contenido.tema)}`, true), parrafo('', false)] : []),
    ...FASES.filter(([, clave]) => texto(contenido[clave])).flatMap(([nombre, clave]) => [
      parrafo(nombre, true),
      ...texto(contenido[clave])
        .split(/\r?\n/)
        .map((linea) => parrafo(linea, false)),
      parrafo('', false),
    ]),
  ];
  return fila.replace(modelo, () => lineas.join('') || parrafo('', false));
}

export async function generarWord(datos: DatosPlanificacion): Promise<Buffer> {
  const zip = await JSZip.loadAsync(await readFile(PLANTILLA));
  const documento = await zip.file('word/document.xml')!.async('string');
  const info = datos.informativos;

  const filas = documento.match(/<w:tr[ >].*?<\/w:tr>/gs)!;
  const i = filas.findIndex((fila) => fila.includes('{{semanaTitulo}}'));
  const [encabezado, cuerpo] = [filas[i], filas[i + 1]];
  const semanas = datos.semanas
    .map(({ numero, inicio, fin, contenido }, orden) =>
      rellenar(encabezado, { semanaTitulo: `SEMANA ${numero}: ${rango(inicio, fin)} abordaje curricular` }) +
      // Los marcadores de la fila se rellenan antes que las actividades, para no tocar el texto del docente
      actividades(
        rellenar(cuerpo.replace('{{actividades}}', '[[actividades]]'), {
          conceptos: texto(contenido.conceptosEsenciales) || (orden === 0 ? datos.titulo : ''),
          destrezas: texto(contenido.destrezas),
          recursos: texto(contenido.recursos),
          indicadores: texto(contenido.indicadoresEvaluacion),
          instrumentos: texto(contenido.tecnicasEvaluacion),
        }).replace('[[actividades]]', '{{actividades}}'),
        contenido,
      ),
    )
    .join('');

  const inicios = datos.semanas.map((s) => s.inicio).sort();
  const finales = datos.semanas.map((s) => s.fin).sort();
  const antes = documento.slice(0, documento.indexOf(encabezado));
  const despues = documento.slice(documento.indexOf(cuerpo) + cuerpo.length);
  const generales: Record<string, string> = {
    unidad: String(datos.unidad),
    trimestre: TRIMESTRES[texto(info.trimestre)] ?? '',
    anioLectivo: datos.anioLectivo,
    docente: datos.docente,
    area: datos.area,
    asignatura: datos.asignatura,
    titulo: datos.titulo,
    curso: datos.curso,
    paralelo: datos.paralelo,
    fechaInicio: inicios.length ? fecha(inicios[0]) : '',
    fechaFin: finales.length ? fecha(finales[finales.length - 1]) : '',
    objetivoUnidad: texto(info.objetivoUnidad),
    objetivoAprendizaje: texto(info.objetivoAprendizaje),
    ejesTransversales: texto(info.ejesTransversales),
    estandarAprendizaje: texto(info.estandarAprendizaje),
    adaptaciones: texto(info.adaptacionesCurriculares) || texto(info.adaptacionesDua),
    fechaAprobacion: datos.aprobadaEn ? fecha(datos.aprobadaEn) : '',
  };
  zip.file('word/document.xml', rellenar(antes, generales) + semanas + rellenar(despues, generales));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
