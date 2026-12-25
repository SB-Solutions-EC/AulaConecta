import { expect, test, type Page } from '@playwright/test';
import { entrar, simularSesion } from './soporte/sesion';

// Revisión de IndexedDB (RNF-01 / ASVS V1): el dato guardado no está en claro y se borra al cerrar sesión.
// Usa el módulo real de la PWA servido por Vite, por lo que solo corre contra el servidor de desarrollo local.
const MARCA = 'MARCA-SECRETA-DE-PRUEBA-NO-REAL';
const TABLA = 'cambios-pendientes';
const ID = '00000000-0000-4000-8000-0000000000aa';

test.skip(Boolean(process.env.E2E_BASE_URL?.trim()), 'Necesita el código fuente de la PWA servido por Vite (entorno local)');

interface InformeBases {
  bases: string[];
  volcado: string;
  contieneMarca: boolean;
  clavesNoExtraibles: boolean;
}

/** Lee todas las bases de IndexedDB tal como están guardadas (sin pasar por la API de la app). */
async function inspeccionarIndexedDb(page: Page, marca: string): Promise<InformeBases> {
  return page.evaluate(async (texto) => {
    const bytesMarca = new TextEncoder().encode(texto);
    const contiene = (datos: Uint8Array): boolean => {
      for (let i = 0; i + bytesMarca.length <= datos.length; i++) {
        if (bytesMarca.every((b, j) => datos[i + j] === b)) return true;
      }
      return false;
    };
    let contieneMarca = false;
    let clavesNoExtraibles = true;
    const volcar = (valor: unknown): unknown => {
      if (ArrayBuffer.isView(valor)) {
        const bytes = new Uint8Array(valor.buffer, valor.byteOffset, valor.byteLength);
        contieneMarca ||= contiene(bytes);
        return `bytes(${bytes.length})`;
      }
      if (valor instanceof CryptoKey) {
        clavesNoExtraibles &&= !valor.extractable;
        return `CryptoKey(extractable=${valor.extractable})`;
      }
      if (valor && typeof valor === 'object') {
        return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, volcar(v)]));
      }
      if (typeof valor === 'string') contieneMarca ||= valor.includes(texto);
      return valor;
    };

    const bases = await indexedDB.databases();
    const registros: unknown[] = [];
    for (const { name } of bases) {
      const bd = await new Promise<IDBDatabase>((resolver, rechazar) => {
        const p = indexedDB.open(name as string);
        p.onsuccess = () => resolver(p.result);
        p.onerror = () => rechazar(p.error);
      });
      for (const almacen of Array.from(bd.objectStoreNames)) {
        const store = bd.transaction(almacen, 'readonly').objectStore(almacen);
        const [claves, valores] = await Promise.all([
          new Promise<IDBValidKey[]>((r) => { const q = store.getAllKeys(); q.onsuccess = () => r(q.result); }),
          new Promise<unknown[]>((r) => { const q = store.getAll(); q.onsuccess = () => r(q.result); }),
        ]);
        claves.forEach((clave, i) => registros.push({ bd: name, almacen, clave: volcar(clave), valor: volcar(valores[i]) }));
      }
      bd.close();
    }
    const volcado = JSON.stringify(registros);
    contieneMarca ||= volcado.includes(texto);
    return { bases: bases.map((b) => b.name as string), volcado, contieneMarca, clavesNoExtraibles };
  }, marca);
}

test.describe('Almacenamiento local cifrado (RNF-01) @sprint9', () => {
  test('el dato no queda en claro en IndexedDB, se recupera por la API y se borra todo al cerrar sesión', async ({
    page,
  }) => {
    await simularSesion(page, ['DOCENTE']);
    await entrar(page);
    await expect(page.getByTestId('usuario-sesion-activa')).toBeVisible();

    // Escritura con el módulo real de la app (misma instancia que usa la PWA)
    await page.evaluate(
      async ([tabla, id, marca]) => {
        const { guardar } = await import(/* @vite-ignore */ '/src/almacenamiento/index.ts');
        await guardar(tabla, id, { cuerpo: marca, n: 1 });
        // Otros restos que también deben desaparecer al cerrar sesión
        await caches.open('precache-prueba');
        localStorage.setItem('aulaconecta:prueba', '1');
        sessionStorage.setItem('aulaconecta:prueba', '1');
      },
      [TABLA, ID, MARCA],
    );

    // 1) Revisión del contenido crudo: hay bases, pero la marca no aparece en ningún registro
    const antes = await inspeccionarIndexedDb(page, MARCA);
    expect(antes.bases.length).toBeGreaterThanOrEqual(2);
    expect(antes.volcado).toContain(ID); // la tabla y el id sí quedan en claro; el contenido no
    expect(antes.contieneMarca).toBe(false);
    expect(antes.clavesNoExtraibles).toBe(true);

    // 2) La API sí lo recupera descifrado
    const recuperado = await page.evaluate(
      async ([tabla, id]) => {
        const { leer } = await import(/* @vite-ignore */ '/src/almacenamiento/index.ts');
        return leer<{ cuerpo: string; n: number }>(tabla, id);
      },
      [TABLA, ID],
    );
    expect(recuperado).toEqual({ cuerpo: MARCA, n: 1 });

    // 3) Al cerrar sesión no queda nada de la app
    await page.getByTestId('boton-cerrar-sesion').click();
    await expect(page.getByTestId('pantalla-inicio-sesion')).toBeVisible();

    await expect
      .poll(() => page.evaluate(async () => (await indexedDB.databases()).length), { timeout: 10_000 })
      .toBe(0);
    const restos = await page.evaluate(async () => ({
      caches: await caches.keys(),
      local: Object.keys(localStorage).filter((k) => k.startsWith('aulaconecta')),
      sesion: Object.keys(sessionStorage).filter((k) => k.startsWith('aulaconecta')),
    }));
    expect(restos).toEqual({ caches: [], local: [], sesion: [] });
  });
});
