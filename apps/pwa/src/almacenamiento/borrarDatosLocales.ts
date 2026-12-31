import { cerrarConexiones, indexedDbDisponible } from './baseIndexedDb';
import { olvidarClaveEnMemoria } from './claveLocal';
import { cerrarBaseLocalDexie } from '../offline/baseLocalDexie';
import { BD_CLAVE, BD_DATOS, CLAVE_CUENTA_LOCAL, ESPERA_BORRADO_MS, PREFIJO_APP } from './constantes';

export interface OpcionesBorrado {
  /** Espera máxima por base si otra pestaña la mantiene abierta. */
  esperaMaximaMs?: number;
}

function borrarBase(nombre: string, esperaMaximaMs: number): Promise<void> {
  return new Promise((resolver) => {
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const terminar = () => {
      clearTimeout(temporizador);
      resolver();
    };
    try {
      const peticion = indexedDB.deleteDatabase(nombre);
      peticion.onsuccess = terminar;
      peticion.onerror = terminar;
      // Bloqueada por otra pestaña: se espera un tiempo acotado (la otra pestaña suelta la conexión al enterarse)
      peticion.onblocked = () => {
        console.warn(`[almacenamiento] borrado de ${nombre} bloqueado por otra pestaña`);
      };
      temporizador = setTimeout(() => {
        console.warn(`[almacenamiento] borrado de ${nombre} sin confirmar tras ${esperaMaximaMs} ms`);
        resolver();
      }, esperaMaximaMs);
    } catch {
      resolver();
    }
  });
}

async function nombresDeBases(): Promise<string[]> {
  const nombres = new Set([BD_DATOS, BD_CLAVE]);
  try {
    const bases = (await indexedDB.databases?.()) ?? [];
    for (const base of bases) {
      if (base.name?.startsWith(PREFIJO_APP)) {
        nombres.add(base.name);
      }
    }
  } catch {
    // Sin databases(): basta con los nombres conocidos
  }
  return [...nombres];
}

async function borrarIndexedDb(esperaMaximaMs: number): Promise<void> {
  if (!indexedDbDisponible()) {
    return;
  }
  cerrarBaseLocalDexie();
  await cerrarConexiones();
  const nombres = await nombresDeBases();
  await Promise.all(nombres.map((nombre) => borrarBase(nombre, esperaMaximaMs)));
}

async function borrarCaches(): Promise<void> {
  if (typeof caches === 'undefined') {
    return;
  }
  const nombres = await caches.keys();
  await Promise.all(nombres.map((nombre) => caches.delete(nombre)));
}

function borrarClavesDe(almacen: Storage): void {
  const claves: string[] = [];
  for (let i = 0; i < almacen.length; i++) {
    const clave = almacen.key(i);
    if (clave?.startsWith(PREFIJO_APP)) {
      claves.push(clave);
    }
  }
  claves.forEach((clave) => almacen.removeItem(clave));
}

function borrarStorage(): void {
  for (const nombre of ['localStorage', 'sessionStorage'] as const) {
    try {
      borrarClavesDe(window[nombre]);
    } catch {
      // Storage bloqueado por el navegador: no hay nada que borrar
    }
  }
}

/**
 * Elimina todo lo que la app guardó en este navegador: bases de IndexedDB (datos y clave de cifrado;
 * sin la clave lo que quedara sería irrecuperable), Cache Storage y claves de localStorage/sessionStorage.
 * Nunca lanza: cada paso falla por separado y el resto continúa.
 */
export async function borrarDatosLocales({ esperaMaximaMs = ESPERA_BORRADO_MS }: OpcionesBorrado = {}): Promise<void> {
  olvidarClaveEnMemoria();
  borrarStorage();
  const pasos = [borrarIndexedDb(esperaMaximaMs), borrarCaches()];
  const resultados = await Promise.allSettled(pasos);
  for (const resultado of resultados) {
    if (resultado.status === 'rejected') {
      console.warn('[almacenamiento] un paso del borrado local falló');
    }
  }
}

/**
 * Al iniciar sesión: si la cuenta es distinta de la que dejó datos en este navegador, se borran sus datos
 * antes de seguir. Después se anota la cuenta actual.
 */
export async function prepararAlmacenamientoDeCuenta(usuarioId: string): Promise<void> {
  let anterior: string | null = null;
  try {
    anterior = window.localStorage.getItem(CLAVE_CUENTA_LOCAL);
  } catch {
    // Sin localStorage no hay marca: no se puede comparar
  }
  if (anterior !== null && anterior !== usuarioId) {
    await borrarDatosLocales();
  }
  try {
    window.localStorage.setItem(CLAVE_CUENTA_LOCAL, usuarioId);
  } catch {
    // Sin almacenamiento disponible: la marca se omite
  }
}
