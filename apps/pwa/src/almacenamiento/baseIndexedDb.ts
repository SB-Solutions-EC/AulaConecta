import { ALMACEN_CLAVES, ALMACEN_REGISTROS, BD_CLAVE, BD_DATOS, VERSION_BD } from './constantes';

/** Conexiones abiertas por esta pestaña, para cerrarlas antes de borrar las bases. */
const conexiones = new Map<string, Promise<IDBDatabase>>();

export function indexedDbDisponible(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

/** Convierte una petición de IndexedDB en una promesa. */
export function esperar<T>(peticion: IDBRequest<T>): Promise<T> {
  return new Promise((resolver, rechazar) => {
    peticion.onsuccess = () => resolver(peticion.result);
    peticion.onerror = () => rechazar(peticion.error ?? new Error('Fallo de IndexedDB'));
  });
}

/** Espera a que la transacción se confirme (o falle) por completo. */
export function esperarTransaccion(transaccion: IDBTransaction): Promise<void> {
  return new Promise((resolver, rechazar) => {
    transaccion.oncomplete = () => resolver();
    transaccion.onerror = () => rechazar(transaccion.error ?? new Error('Fallo de IndexedDB'));
    transaccion.onabort = () => rechazar(transaccion.error ?? new Error('Transacción abortada'));
  });
}

function abrir(nombre: string, almacen: string): Promise<IDBDatabase> {
  return new Promise((resolver, rechazar) => {
    const peticion = indexedDB.open(nombre, VERSION_BD);
    peticion.onupgradeneeded = () => {
      peticion.result.createObjectStore(almacen);
    };
    peticion.onerror = () => rechazar(peticion.error ?? new Error('No se pudo abrir IndexedDB'));
    peticion.onsuccess = () => {
      const bd = peticion.result;
      const olvidar = () => {
        conexiones.delete(nombre);
        bd.close();
      };
      // Otra pestaña quiere borrar la base (cierre de sesión): se suelta la conexión para no bloquearla
      bd.onversionchange = olvidar;
      bd.onclose = () => conexiones.delete(nombre);
      resolver(bd);
    };
  });
}

function conexion(nombre: string, almacen: string): Promise<IDBDatabase> {
  let abierta = conexiones.get(nombre);
  if (!abierta) {
    abierta = abrir(nombre, almacen);
    // Si falla, no se guarda el fallo: el siguiente intento vuelve a abrir
    abierta.catch(() => conexiones.delete(nombre));
    conexiones.set(nombre, abierta);
  }
  return abierta;
}

export const abrirBaseDatos = (): Promise<IDBDatabase> => conexion(BD_DATOS, ALMACEN_REGISTROS);
export const abrirBaseClave = (): Promise<IDBDatabase> => conexion(BD_CLAVE, ALMACEN_CLAVES);

/** Cierra todas las conexiones que esta pestaña mantiene abiertas. */
export async function cerrarConexiones(): Promise<void> {
  const abiertas = [...conexiones.values()];
  conexiones.clear();
  const resultados = await Promise.allSettled(abiertas);
  for (const resultado of resultados) {
    if (resultado.status === 'fulfilled') {
      resultado.value.close();
    }
  }
}
