/** Prefijo de todo lo que la app deja en el navegador: sirve para encontrarlo y borrarlo al cerrar sesión. */
export const PREFIJO_APP = 'aulaconecta';

export const BD_DATOS = `${PREFIJO_APP}-datos`;
export const BD_CLAVE = `${PREFIJO_APP}-clave`;
export const VERSION_BD = 1;

export const ALMACEN_REGISTROS = 'registros';
export const ALMACEN_CLAVES = 'claves';
export const ID_CLAVE_LOCAL = 'principal';

/** Versión del formato de cada registro cifrado; un registro con otra versión se descarta. */
export const VERSION_FORMATO = 1;
export const BYTES_IV = 12;
export const BITS_CLAVE = 256;

/** Cuenta que dejó datos en este navegador (para no mezclar datos de cuentas distintas). */
export const CLAVE_CUENTA_LOCAL = `${PREFIJO_APP}:cuenta-local`;

/** Espera máxima de `deleteDatabase` si otra pestaña mantiene la base abierta. */
export const ESPERA_BORRADO_MS = 3000;
