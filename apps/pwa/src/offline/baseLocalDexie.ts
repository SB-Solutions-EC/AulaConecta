import Dexie, { type Table } from 'dexie';
import {
  eliminar,
  guardar,
  leer,
  listar,
} from '../almacenamiento/almacenCifrado';
import { PREFIJO_APP } from '../almacenamiento/constantes';

export const BD_LOCAL_DEXIE = `${PREFIJO_APP}-local`;

export const TABLAS_LOCALES = [
  'calificaciones',
  'asistencias',
  'tareas',
  'planificaciones',
  'colaCambios',
] as const;

export type TablaLocal = (typeof TABLAS_LOCALES)[number];

/** Metadato de índice no sensible guardado en Dexie (el contenido real vive cifrado en AES-GCM). */
export interface IndiceRegistroLocal {
  clave: string;
  tabla: TablaLocal;
  id: string;
  actualizadoEn: string;
}

/** Metadato de sincronización incremental (por ejemplo, marca de última descarga). */
export interface MetadatoSincronizacion {
  clave: string;
  valor: string;
  actualizadoEn: string;
}

export class BaseLocalDexie extends Dexie {
  public indiceRegistros!: Table<IndiceRegistroLocal, string>;
  public metadatosSync!: Table<MetadatoSincronizacion, string>;

  constructor(nombre: string = BD_LOCAL_DEXIE) {
    super(nombre);
    this.version(1).stores({
      indiceRegistros: 'clave, tabla, actualizadoEn',
      metadatosSync: 'clave',
    });
  }
}

let instanciaBase: BaseLocalDexie | null = null;

function claveCompuesta(tabla: TablaLocal, id: string): string {
  return `${tabla}:${id}`;
}

export function obtenerBaseLocalDexie(): BaseLocalDexie {
  if (!instanciaBase) {
    instanciaBase = new BaseLocalDexie();
  }
  return instanciaBase;
}

/**
 * Cierra la conexión abierta de Dexie para permitir un borrado limpio de IndexedDB al cerrar sesión.
 */
export function cerrarBaseLocalDexie(): void {
  if (instanciaBase) {
    instanciaBase.close();
    instanciaBase = null;
  }
}

/**
 * Elimina completamente la base local Dexie (`aulaconecta-local`).
 */
export async function limpiarBaseLocalDexie(): Promise<void> {
  const actual = instanciaBase;
  instanciaBase = null;
  if (actual) {
    await actual.delete();
  } else {
    await Dexie.delete(BD_LOCAL_DEXIE);
  }
}

/**
 * Guarda un registro cifrado con AES-GCM 256 en el almacén seguro y actualiza su índice en Dexie.
 * El contenido sensible nunca se escribe en texto plano dentro de Dexie.
 */
export async function guardarRegistroLocal<T>(
  tabla: TablaLocal,
  id: string,
  valor: T,
): Promise<void> {
  await guardar(tabla, id, valor);
  const bd = obtenerBaseLocalDexie();
  await bd.indiceRegistros.put({
    clave: claveCompuesta(tabla, id),
    tabla,
    id,
    actualizadoEn: new Date().toISOString(),
  });
}

/**
 * Lee y descifra un registro local por tabla e identificador.
 */
export function leerRegistroLocal<T>(
  tabla: TablaLocal,
  id: string,
): Promise<T | undefined> {
  return leer<T>(tabla, id);
}

/**
 * Lista y descifra todos los registros almacenados de una tabla local.
 */
export function listarRegistrosLocales<T>(tabla: TablaLocal): Promise<T[]> {
  return listar<T>(tabla);
}

/**
 * Elimina un registro cifrado y su índice en Dexie.
 */
export async function eliminarRegistroLocal(
  tabla: TablaLocal,
  id: string,
): Promise<void> {
  await eliminar(tabla, id);
  const bd = obtenerBaseLocalDexie();
  await bd.indiceRegistros.delete(claveCompuesta(tabla, id));
}

/**
 * Cuenta rápidamente los registros indexados en cada tabla local usando Dexie.
 */
export async function contarRegistrosPorTabla(): Promise<
  Record<TablaLocal, number>
> {
  const bd = obtenerBaseLocalDexie();
  const conteos: Record<TablaLocal, number> = {
    calificaciones: 0,
    asistencias: 0,
    tareas: 0,
    planificaciones: 0,
    colaCambios: 0,
  };
  const indices = await bd.indiceRegistros.toArray();
  for (const registro of indices) {
    if (registro.tabla in conteos) {
      conteos[registro.tabla] += 1;
    }
  }
  return conteos;
}

/**
 * Persiste un metadato no sensible de sincronización (por ejemplo, cursor `ultimaDescarga`).
 */
export async function guardarMetadatoSync(
  clave: string,
  valor: string,
): Promise<void> {
  const bd = obtenerBaseLocalDexie();
  await bd.metadatosSync.put({
    clave,
    valor,
    actualizadoEn: new Date().toISOString(),
  });
}

/**
 * Lee un metadato de sincronización previamente almacenado en Dexie.
 */
export async function leerMetadatoSync(
  clave: string,
): Promise<string | undefined> {
  const bd = obtenerBaseLocalDexie();
  const registro = await bd.metadatosSync.get(clave);
  return registro?.valor;
}
