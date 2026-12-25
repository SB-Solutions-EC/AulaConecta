import { abrirBaseDatos, esperar, esperarTransaccion } from './baseIndexedDb';
import { obtenerClaveLocal } from './claveLocal';
import { ALMACEN_REGISTROS, BYTES_IV, VERSION_FORMATO } from './constantes';

/**
 * Registro tal como queda en IndexedDB. Los campos no revelan el contenido; la tabla y el id
 * (UUID) forman la clave del registro y son lo único que queda en claro.
 */
interface RegistroCifrado {
  v: number;
  iv: Uint8Array<ArrayBuffer>;
  datos: Uint8Array<ArrayBuffer>;
}

type ClaveRegistro = [tabla: string, id: string];

const codificador = new TextEncoder();
const decodificador = new TextDecoder();

function validarNombre(nombre: string, campo: string): void {
  if (typeof nombre !== 'string' || nombre.length === 0) {
    throw new TypeError(`${campo} debe ser un texto no vacío`);
  }
}

/** Datos adicionales autenticados: atan el cifrado a su tabla e id (un registro copiado a otro sitio no descifra). */
const datosAdicionales = (tabla: string, id: string): Uint8Array<ArrayBuffer> => codificador.encode(JSON.stringify([tabla, id]));

// Se comprueba con ArrayBuffer.isView y no con instanceof: los datos clonados por IndexedDB pueden venir de otro contexto
const esBytes = (x: unknown): x is Uint8Array<ArrayBuffer> => ArrayBuffer.isView(x) && x.byteLength > 0;

const esRegistroValido = (r: unknown): r is RegistroCifrado =>
  typeof r === 'object' &&
  r !== null &&
  (r as RegistroCifrado).v === VERSION_FORMATO &&
  esBytes((r as RegistroCifrado).iv) &&
  (r as RegistroCifrado).iv.byteLength === BYTES_IV &&
  esBytes((r as RegistroCifrado).datos);

async function cifrar(tabla: string, id: string, valor: unknown): Promise<RegistroCifrado> {
  const clave = await obtenerClaveLocal();
  // IV nuevo en cada escritura: con AES-GCM repetir IV con la misma clave rompe la confidencialidad
  const iv = crypto.getRandomValues(new Uint8Array(BYTES_IV));
  const datos = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: datosAdicionales(tabla, id) },
    clave,
    codificador.encode(JSON.stringify(valor)),
  );
  return { v: VERSION_FORMATO, iv, datos: new Uint8Array(datos) };
}

/** Descifra un registro; devuelve `undefined` y el motivo (sin datos) si no se puede. */
async function descifrar<T>(
  tabla: string,
  id: string,
  registro: unknown,
): Promise<{ valor: T } | { motivo: string }> {
  if (!esRegistroValido(registro)) {
    return { motivo: 'formato desconocido' };
  }
  try {
    const clave = await obtenerClaveLocal();
    const claro = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: registro.iv, additionalData: datosAdicionales(tabla, id) },
      clave,
      registro.datos,
    );
    return { valor: JSON.parse(decodificador.decode(claro)) as T };
  } catch {
    return { motivo: 'no se pudo descifrar (manipulado, otra clave o ubicación)' };
  }
}

async function descartar(tabla: string, id: string, motivo: string): Promise<void> {
  // Nunca se registra el contenido: solo el motivo y la ubicación
  console.warn(`[almacenamiento] registro descartado en ${tabla}/${id}: ${motivo}`);
  await eliminar(tabla, id).catch(() => undefined);
}

/** Guarda (o reemplaza) un valor serializable en JSON, cifrado. */
export async function guardar<T>(tabla: string, id: string, valor: T): Promise<void> {
  validarNombre(tabla, 'tabla');
  validarNombre(id, 'id');
  const registro = await cifrar(tabla, id, valor);
  const bd = await abrirBaseDatos();
  const transaccion = bd.transaction(ALMACEN_REGISTROS, 'readwrite');
  transaccion.objectStore(ALMACEN_REGISTROS).put(registro, [tabla, id] satisfies ClaveRegistro);
  await esperarTransaccion(transaccion);
}

/** Lee un valor; si no existe o no se puede descifrar, devuelve `undefined`. */
export async function leer<T>(tabla: string, id: string): Promise<T | undefined> {
  validarNombre(tabla, 'tabla');
  validarNombre(id, 'id');
  const bd = await abrirBaseDatos();
  const crudo: unknown = await esperar(
    bd.transaction(ALMACEN_REGISTROS, 'readonly').objectStore(ALMACEN_REGISTROS).get([tabla, id]),
  );
  if (crudo === undefined) {
    return undefined;
  }
  const resultado = await descifrar<T>(tabla, id, crudo);
  if ('valor' in resultado) {
    return resultado.valor;
  }
  await descartar(tabla, id, resultado.motivo);
  return undefined;
}

/** Todos los valores legibles de una tabla; los registros dañados se descartan. */
export async function listar<T>(tabla: string): Promise<T[]> {
  validarNombre(tabla, 'tabla');
  const bd = await abrirBaseDatos();
  const almacen = bd.transaction(ALMACEN_REGISTROS, 'readonly').objectStore(ALMACEN_REGISTROS);
  const rango = IDBKeyRange.bound([tabla], [tabla, []]);
  const [claves, crudos] = await Promise.all([
    esperar(almacen.getAllKeys(rango)) as Promise<ClaveRegistro[]>,
    esperar(almacen.getAll(rango)) as Promise<unknown[]>,
  ]);
  const valores: T[] = [];
  for (const [indice, clave] of claves.entries()) {
    const resultado = await descifrar<T>(tabla, clave[1], crudos[indice]);
    if ('valor' in resultado) {
      valores.push(resultado.valor);
    } else {
      await descartar(tabla, clave[1], resultado.motivo);
    }
  }
  return valores;
}

export async function eliminar(tabla: string, id: string): Promise<void> {
  validarNombre(tabla, 'tabla');
  validarNombre(id, 'id');
  const bd = await abrirBaseDatos();
  const transaccion = bd.transaction(ALMACEN_REGISTROS, 'readwrite');
  transaccion.objectStore(ALMACEN_REGISTROS).delete([tabla, id]);
  await esperarTransaccion(transaccion);
}
