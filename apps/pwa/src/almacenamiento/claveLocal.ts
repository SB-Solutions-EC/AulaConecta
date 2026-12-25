import { abrirBaseClave, esperar, esperarTransaccion } from './baseIndexedDb';
import { ALMACEN_CLAVES, BITS_CLAVE, ID_CLAVE_LOCAL } from './constantes';

// Sin instanceof: CryptoKey no existe como global en todos los entornos (p. ej. jsdom)
const esClave = (x: unknown): x is CryptoKey => Object.prototype.toString.call(x) === '[object CryptoKey]';

let claveEnMemoria: Promise<CryptoKey> | null = null;

function generarClave(): Promise<CryptoKey> {
  // extractable: false → la clave nunca sale de WebCrypto (ni exportKey ni serialización)
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: BITS_CLAVE }, false, ['encrypt', 'decrypt']);
}

async function leerOCrearClave(): Promise<CryptoKey> {
  const bd = await abrirBaseClave();
  const existente = await esperar(
    bd.transaction(ALMACEN_CLAVES, 'readonly').objectStore(ALMACEN_CLAVES).get(ID_CLAVE_LOCAL),
  );
  if (esClave(existente)) {
    return existente;
  }

  // Dos pestañas pueden llegar aquí a la vez: gana la primera que escribe y la otra adopta esa clave
  const nueva = await generarClave();
  const transaccion = bd.transaction(ALMACEN_CLAVES, 'readwrite');
  const almacen = transaccion.objectStore(ALMACEN_CLAVES);
  const yaGuardada = await esperar(almacen.get(ID_CLAVE_LOCAL));
  const definitiva = esClave(yaGuardada) ? yaGuardada : nueva;
  if (definitiva === nueva) {
    almacen.put(nueva, ID_CLAVE_LOCAL);
  }
  await esperarTransaccion(transaccion);
  return definitiva;
}

/** Clave AES-GCM local: se crea en el primer uso y se guarda como CryptoKey no extraíble. */
export function obtenerClaveLocal(): Promise<CryptoKey> {
  if (!claveEnMemoria) {
    claveEnMemoria = leerOCrearClave();
    claveEnMemoria.catch(() => {
      claveEnMemoria = null;
    });
  }
  return claveEnMemoria;
}

/** Olvida la clave cargada en memoria (al borrar los datos locales). */
export function olvidarClaveEnMemoria(): void {
  claveEnMemoria = null;
}
