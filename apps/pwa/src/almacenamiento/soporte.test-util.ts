import { BD_DATOS, ALMACEN_REGISTROS } from './constantes';

/** Lee todos los registros crudos (tal como quedan en IndexedDB) con una conexión independiente. */
export function leerRegistrosCrudos(): Promise<{ clave: IDBValidKey; valor: unknown }[]> {
  return new Promise((resolver, rechazar) => {
    const peticion = indexedDB.open(BD_DATOS);
    peticion.onerror = () => rechazar(peticion.error);
    peticion.onsuccess = () => {
      const bd = peticion.result;
      const almacen = bd.transaction(ALMACEN_REGISTROS, 'readonly').objectStore(ALMACEN_REGISTROS);
      const claves = almacen.getAllKeys();
      const valores = almacen.getAll();
      valores.onsuccess = () => {
        const resultado = claves.result.map((clave, i) => ({ clave, valor: valores.result[i] as unknown }));
        bd.close();
        resolver(resultado);
      };
      valores.onerror = () => rechazar(valores.error);
    };
  });
}

/** Sustituye un registro crudo sin pasar por la API (simula manipulación). */
export function escribirRegistroCrudo(clave: IDBValidKey, valor: unknown): Promise<void> {
  return new Promise((resolver, rechazar) => {
    const peticion = indexedDB.open(BD_DATOS);
    peticion.onerror = () => rechazar(peticion.error);
    peticion.onsuccess = () => {
      const bd = peticion.result;
      const tx = bd.transaction(ALMACEN_REGISTROS, 'readwrite');
      tx.objectStore(ALMACEN_REGISTROS).put(valor, clave);
      tx.oncomplete = () => {
        bd.close();
        resolver();
      };
      tx.onerror = () => rechazar(tx.error);
    };
  });
}
