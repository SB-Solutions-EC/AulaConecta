import { beforeEach, describe, expect, it, vi } from 'vitest';
import { guardar, leer } from './almacenCifrado';
import { borrarDatosLocales, prepararAlmacenamientoDeCuenta } from './borrarDatosLocales';
import { BD_CLAVE, BD_DATOS, CLAVE_CUENTA_LOCAL } from './constantes';

const ID = '00000000-0000-4000-8000-000000000001';

async function basesDeLaApp(): Promise<string[]> {
  return (await indexedDB.databases()).map((b) => b.name ?? '');
}

/** Cache Storage mínimo en memoria (jsdom no lo trae). */
function simularCacheStorage(): Map<string, true> {
  const abiertas = new Map<string, true>();
  vi.stubGlobal('caches', {
    open: (nombre: string) => Promise.resolve(abiertas.set(nombre, true)),
    keys: () => Promise.resolve([...abiertas.keys()]),
    delete: (nombre: string) => Promise.resolve(abiertas.delete(nombre)),
  });
  return abiertas;
}

describe('borrarDatosLocales', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    simularCacheStorage();
    await borrarDatosLocales();
  });

  it('elimina bases de IndexedDB, caches y claves de storage de la app, y conserva lo ajeno', async () => {
    await guardar('t', ID, { n: 1 });
    expect(await basesDeLaApp()).toEqual(expect.arrayContaining([BD_DATOS, BD_CLAVE]));
    await caches.open('precache-v1');
    localStorage.setItem('aulaconecta:alertas-vistas:u1', '[]');
    sessionStorage.setItem('aulaconecta:temporal', 'x');
    localStorage.setItem('otra-app:ajustes', 'ajena');

    await borrarDatosLocales();

    expect(await basesDeLaApp()).toEqual([]);
    expect(await caches.keys()).toEqual([]);
    expect(localStorage.getItem('aulaconecta:alertas-vistas:u1')).toBeNull();
    expect(sessionStorage.getItem('aulaconecta:temporal')).toBeNull();
    expect(localStorage.getItem('otra-app:ajustes')).toBe('ajena');
    localStorage.removeItem('otra-app:ajustes');
  });

  it('después de borrar, los datos son irrecuperables y se genera una clave nueva', async () => {
    await guardar('t', ID, { n: 1 });
    await borrarDatosLocales();
    expect(await leer('t', ID)).toBeUndefined();
    await guardar('t', ID, { n: 2 });
    expect(await leer('t', ID)).toEqual({ n: 2 });
  });

  it('funciona con conexiones abiertas por la propia app', async () => {
    await guardar('t', ID, { n: 1 });
    await leer('t', ID);
    await expect(borrarDatosLocales()).resolves.toBeUndefined();
    expect(await basesDeLaApp()).toEqual([]);
  });

  it('no se cuelga si otra pestaña mantiene la base abierta: resuelve tras la espera máxima', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bd = await new Promise<IDBDatabase>((resolver, rechazar) => {
      const p = indexedDB.open(BD_DATOS, 1);
      p.onupgradeneeded = () => p.result.createObjectStore('x');
      p.onsuccess = () => resolver(p.result);
      p.onerror = () => rechazar(p.error);
    });
    const inicio = Date.now();
    await borrarDatosLocales({ esperaMaximaMs: 100 });
    expect(Date.now() - inicio).toBeLessThan(2000);
    bd.close();
    await borrarDatosLocales();
  });

  it('resuelve aunque IndexedDB, caches y storage no estén disponibles', async () => {
    vi.stubGlobal('indexedDB', undefined);
    vi.stubGlobal('caches', undefined);
    vi.spyOn(Storage.prototype, 'key').mockImplementation(() => {
      throw new Error('storage bloqueado');
    });
    localStorage.setItem('aulaconecta:x', '1');
    await expect(borrarDatosLocales()).resolves.toBeUndefined();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
    simularCacheStorage();
  });

  it('resuelve aunque falle un paso (caches.keys rechaza)', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('caches', { keys: () => Promise.reject(new Error('fallo')), delete: vi.fn() });
    await expect(borrarDatosLocales()).resolves.toBeUndefined();
    expect(aviso).toHaveBeenCalled();
    simularCacheStorage();
  });

  it('descubre y borra otras bases de la app listadas por indexedDB.databases()', async () => {
    await new Promise<void>((resolver) => {
      const p = indexedDB.open('aulaconecta-otra', 1);
      p.onsuccess = () => {
        p.result.close();
        resolver();
      };
    });
    await borrarDatosLocales();
    expect(await basesDeLaApp()).toEqual([]);
  });

  it('funciona si databases() no existe o falla', async () => {
    await guardar('t', ID, { n: 1 });
    vi.spyOn(indexedDB, 'databases').mockRejectedValue(new Error('no soportado'));
    await borrarDatosLocales();
    vi.restoreAllMocks();
    expect(await basesDeLaApp()).toEqual([]);
  });
});

describe('prepararAlmacenamientoDeCuenta (cambio de cuenta)', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await borrarDatosLocales();
  });

  it('el primer inicio de sesión solo anota la cuenta', async () => {
    await prepararAlmacenamientoDeCuenta('u1');
    expect(localStorage.getItem(CLAVE_CUENTA_LOCAL)).toBe('u1');
  });

  it('la misma cuenta conserva sus datos locales', async () => {
    await prepararAlmacenamientoDeCuenta('u1');
    await guardar('t', ID, { n: 1 });
    await prepararAlmacenamientoDeCuenta('u1');
    expect(await leer('t', ID)).toEqual({ n: 1 });
  });

  it('una cuenta distinta no ve ni deja rastro de los datos de la anterior', async () => {
    await prepararAlmacenamientoDeCuenta('u1');
    await guardar('t', ID, { n: 1 });
    localStorage.setItem('aulaconecta:alertas-vistas:u1', '[]');

    await prepararAlmacenamientoDeCuenta('u2');

    expect(await basesDeLaApp()).toEqual([]);
    expect(localStorage.getItem('aulaconecta:alertas-vistas:u1')).toBeNull();
    expect(localStorage.getItem(CLAVE_CUENTA_LOCAL)).toBe('u2');
    expect(await leer('t', ID)).toBeUndefined();
  });

  it('tolera localStorage no disponible', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    await expect(prepararAlmacenamientoDeCuenta('u1')).resolves.toBeUndefined();
  });
});
