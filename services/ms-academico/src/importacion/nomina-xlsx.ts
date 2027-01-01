import { ExcepcionApi } from '../comun/excepcion-api';
import { LIMITES_CARGA } from './limites';
import { extraer, leerDirectorio } from './zip';

// Lee las filas de una nómina (RF-04, T1112-M) sin dependencias nuevas: el .xlsx ya pasó los controles de
// carga (T1112-A), así que aquí solo se extraen tres columnas de texto: A cédula, B nombres, C apellidos.
// El contenido se descomprime con el lector de zip.ts, que respeta los límites aunque los encabezados mientan.

export interface FilaNomina {
  /** Número de fila en la hoja (1 es el encabezado). */
  fila: number;
  /** Textos de las columnas A, B y C, sin espacios. */
  celdas: [string, string, string];
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodificar(texto: string): string {
  return texto.replace(/&(amp|lt|gt|quot|apos|#x[0-9a-fA-F]+|#\d+);/g, (coincidencia, entidad: string) => {
    if (entidad.startsWith('#')) {
      const punto = entidad[1] === 'x' ? Number.parseInt(entidad.slice(2), 16) : Number.parseInt(entidad.slice(1), 10);
      return punto > 0 && punto <= 0x10ffff ? String.fromCodePoint(punto) : '';
    }
    return ENTIDADES[entidad] ?? coincidencia;
  });
}

export const textoDeTags = (xml: string): string => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((t) => decodificar(t[1])).join('');

/** Cadenas compartidas del libro (xl/sharedStrings.xml): cada <si> es una cadena, con sus partes de formato. */
export function leerCadenasCompartidas(xml: string): string[] {
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((si) => textoDeTags(si[1]));
}

/** A = 0, B = 1, ..., Z = 25, AA = 26. */
export function indiceDeColumna(letras: string): number {
  return [...letras].reduce((total, letra) => total * 26 + (letra.charCodeAt(0) - 64), 0) - 1;
}

function hojaDelLibro(contenido: Buffer): { hoja: string; cadenas: string[] } {
  const entradas = leerDirectorio(contenido, LIMITES_CARGA.entradasZip);
  const leer = (nombre: string): string | undefined => {
    const entrada = entradas.find((e) => e.nombre === nombre);
    return entrada ? extraer(contenido, entrada, LIMITES_CARGA.descomprimidoTotal).toString('utf8') : undefined;
  };

  // La primera hoja del libro: su relación (r:id) apunta al archivo real, que no siempre se llama sheet1.xml
  let destino = 'xl/worksheets/sheet1.xml';
  const libro = leer('xl/workbook.xml') ?? '';
  const rid = /<sheet\b[^>]*?\br:id="([^"]+)"/.exec(libro)?.[1];
  if (rid) {
    const relacion = new RegExp(`<Relationship\\b[^>]*\\bId="${rid}"[^>]*>`).exec(leer('xl/_rels/workbook.xml.rels') ?? '')?.[0];
    const objetivo = relacion ? /\bTarget="([^"]+)"/.exec(relacion)?.[1] : undefined;
    if (objetivo) {
      destino = objetivo.startsWith('/') ? objetivo.slice(1) : `xl/${objetivo}`;
    }
  }
  const hoja = leer(destino);
  if (hoja === undefined) {
    throw new ExcepcionApi(400, 'ARCHIVO_DANADO', 'No se encontró la hoja de datos. Ábrelo en Excel y guárdalo de nuevo como .xlsx.');
  }
  return { hoja, cadenas: leerCadenasCompartidas(leer('xl/sharedStrings.xml') ?? '') };
}

/**
 * Filas con datos de la primera hoja, desde la fila 2. Las filas completamente vacías se omiten.
 * Las celdas de número (por ejemplo una cédula sin el cero inicial) se leen tal como están: la revisión
 * de la cédula las rechazará con un mensaje por fila.
 */
export function leerFilasNomina(contenido: Buffer): FilaNomina[] {
  const { hoja, cadenas } = hojaDelLibro(contenido);
  const filas: FilaNomina[] = [];

  for (const fila of hoja.matchAll(/<row\b([^>]*?)(?<!\/)>([\s\S]*?)<\/row>/g)) {
    const numero = Number(/\br="(\d+)"/.exec(fila[1])?.[1]);
    if (!Number.isInteger(numero) || numero < 2) {
      continue;
    }
    const celdas: [string, string, string] = ['', '', ''];
    for (const celda of fila[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const atributos = celda[1];
      const referencia = /\br="([A-Z]+)\d+"/.exec(atributos);
      const columna = referencia ? indiceDeColumna(referencia[1]) : -1;
      if (columna < 0 || columna > 2) {
        continue;
      }
      const tipo = /\bt="([^"]+)"/.exec(atributos)?.[1];
      const cuerpo = celda[2] ?? '';
      let valor: string;
      if (tipo === 'inlineStr') {
        valor = textoDeTags(cuerpo);
      } else if (tipo === 's') {
        valor = cadenas[Number(/<v>(\d+)<\/v>/.exec(cuerpo)?.[1])] ?? '';
      } else {
        valor = decodificar(/<v>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1] ?? '');
      }
      celdas[columna] = valor.trim();
    }
    if (celdas.some((valor) => valor !== '')) {
      filas.push({ fila: numero, celdas });
    }
  }
  return filas;
}
