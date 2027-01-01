import { ExcepcionApi } from '../comun/excepcion-api';
import { LibroValidado, ReglasLibro } from '../importacion/libro-excel';
import { LIMITES_CARGA } from '../importacion/limites';
import { decodificar, indiceDeColumna, leerCadenasCompartidas, textoDeTags } from '../importacion/nomina-xlsx';
import { extraer, leerDirectorio } from '../importacion/zip';

// Lee una hoja del libro oficial de calificaciones (RF-27, T0111-M). Formato del colegio: encabezados en las
// filas 4 a 6 y un estudiante por fila desde la 7: A número, B nombre, C-G aportes individuales, H su promedio,
// I-M aportes grupales, N su promedio, Q refuerzo, S proyecto, U examen y W nota final. De las fórmulas solo
// se lee el valor ya calculado.

const PRIMERA_FILA = 7;

/** Controles de carga de este libro: 12 cursos y unas 120 partes en 2025-2026, con fórmulas en los promedios. */
export const REGLAS_LIBRO_CALIFICACIONES: ReglasLibro = { hojas: 20, formulas: true, entradas: 300 };

export interface FilaLibro {
  fila: number;
  nombre: string;
  /** Texto de cada celda por letra de columna; ausente si está vacía. */
  celdas: Record<string, string>;
}

/** Nombres de las hojas y la ruta de cada una dentro del ZIP. */
function hojasDelLibro(leer: (ruta: string) => string | undefined): { nombre: string; ruta: string }[] {
  const relaciones = leer('xl/_rels/workbook.xml.rels') ?? '';
  return [...(leer('xl/workbook.xml') ?? '').matchAll(/<sheet\b([^>]*?)\/?>/g)].map((hoja) => {
    const rid = /\br:id="([^"]+)"/.exec(hoja[1])?.[1];
    const relacion = [...relaciones.matchAll(/<Relationship\b[^>]*>/g)].find((r) => /\bId="([^"]+)"/.exec(r[0])?.[1] === rid)?.[0] ?? '';
    const destino = /\bTarget="([^"]+)"/.exec(relacion)?.[1] ?? '';
    return {
      nombre: decodificar(/\bname="([^"]*)"/.exec(hoja[1])?.[1] ?? ''),
      ruta: destino.startsWith('/') ? destino.slice(1) : `xl/${destino}`,
    };
  });
}

function celdasPorFila(xml: string, cadenas: string[]): Map<number, Record<string, string>> {
  const filas = new Map<number, Record<string, string>>();
  for (const celda of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const referencia = /\br="([A-Z]+)(\d+)"/.exec(celda[1]);
    if (!referencia || indiceDeColumna(referencia[1]) >= LIMITES_CARGA.columnas) {
      continue;
    }
    const tipo = /\bt="([^"]+)"/.exec(celda[1])?.[1];
    const cuerpo = celda[2] ?? '';
    const crudo = /<v>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1] ?? '';
    let valor: string;
    if (tipo === 'inlineStr') {
      valor = textoDeTags(cuerpo);
    } else if (tipo === 's') {
      valor = cadenas[Number(crudo)] ?? '';
    } else {
      valor = decodificar(crudo);
    }
    if (valor.trim() !== '') {
      const numero = Number(referencia[2]);
      const fila = filas.get(numero) ?? {};
      fila[referencia[1]] = valor.trim();
      filas.set(numero, fila);
    }
  }
  return filas;
}

const sinTildes = (texto: string): string => texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase();

/**
 * Hojas del libro y, si se sabe cuál leer, sus filas de estudiantes.
 * @param hoja nombre de la hoja; se puede omitir cuando el libro tiene una sola.
 */
export function leerLibroCalificaciones(libro: LibroValidado, hoja?: string): { hojas: string[]; hoja: string | null; filas: FilaLibro[] } {
  const entradas = leerDirectorio(libro.contenido, REGLAS_LIBRO_CALIFICACIONES.entradas);
  const leer = (ruta: string): string | undefined => {
    const entrada = entradas.find((e) => e.nombre === ruta);
    return entrada ? extraer(libro.contenido, entrada, LIMITES_CARGA.descomprimidoTotal).toString('utf8') : undefined;
  };
  const disponibles = hojasDelLibro(leer);
  const hojas = disponibles.map((h) => h.nombre);
  const elegida = hoja ? disponibles.find((h) => h.nombre === hoja) : disponibles.length === 1 ? disponibles[0] : undefined;
  if (hoja && !elegida) {
    throw new ExcepcionApi(400, 'HOJA_NO_ENCONTRADA', 'El libro no tiene la hoja elegida.');
  }
  if (!elegida) {
    return { hojas, hoja: null, filas: [] };
  }

  const celdas = celdasPorFila(leer(elegida.ruta) ?? '', leerCadenasCompartidas(leer('xl/sharedStrings.xml') ?? ''));
  if (sinTildes(celdas.get(6)?.B ?? '') !== 'NOMINA' || !sinTildes(celdas.get(5)?.C ?? '').includes('INDIVIDUALES')) {
    throw new ExcepcionApi(400, 'FORMATO_NO_RECONOCIDO', 'La hoja elegida no tiene el formato del libro oficial de calificaciones.');
  }
  // Un estudiante tiene número y nombre; las tablas de resumen que van debajo no cumplen las dos cosas
  const filas = [...celdas.entries()]
    .filter(([fila, c]) => fila >= PRIMERA_FILA && c.A !== undefined && Number.isInteger(Number(c.A)) && c.B !== undefined && Number.isNaN(Number(c.B)))
    .sort(([a], [b]) => a - b)
    .map(([fila, c]) => ({ fila, nombre: c.B, celdas: c }));
  if (filas.length === 0) {
    throw new ExcepcionApi(400, 'ARCHIVO_SIN_DATOS', 'La hoja elegida no tiene estudiantes.');
  }
  return { hojas, hoja: elegida.nombre, filas };
}
