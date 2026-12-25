import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eliminar, guardar, leer, listar } from './almacenCifrado';
import { borrarDatosLocales } from './borrarDatosLocales';
import { obtenerClaveLocal } from './claveLocal';
import { escribirRegistroCrudo, leerRegistrosCrudos } from './soporte.test-util';

const TABLA = 'cambios-pendientes';
const ID = '00000000-0000-4000-8000-000000000001';
const ID_2 = '00000000-0000-4000-8000-000000000002';
const MARCA = 'TEXTO-RECONOCIBLE-DE-PRUEBA';

interface Cambio {
  nota: string;
  n: number;
}

async function registroCrudo(id = ID) {
  const registros = await leerRegistrosCrudos();
  const encontrado = registros.find((r) => (r.clave as string[])[1] === id);
  return encontrado as { clave: string[]; valor: { v: number; iv: Uint8Array; datos: Uint8Array } };
}

describe('Almacén local cifrado (AES-GCM)', () => {
  beforeEach(async () => {
    await borrarDatosLocales();
    vi.restoreAllMocks();
  });

  it('guarda y recupera el valor original', async () => {
    await guardar<Cambio>(TABLA, ID, { nota: MARCA, n: 7 });
    expect(await leer<Cambio>(TABLA, ID)).toEqual({ nota: MARCA, n: 7 });
  });

  it('devuelve undefined si el registro no existe', async () => {
    expect(await leer(TABLA, ID)).toBeUndefined();
  });

  it('reemplaza el valor al guardar de nuevo en el mismo id', async () => {
    await guardar(TABLA, ID, { n: 1 });
    await guardar(TABLA, ID, { n: 2 });
    expect(await leer(TABLA, ID)).toEqual({ n: 2 });
  });

  it('dos escrituras del mismo valor usan IV y texto cifrado distintos', async () => {
    await guardar(TABLA, ID, { nota: MARCA });
    const primero = await registroCrudo();
    await guardar(TABLA, ID, { nota: MARCA });
    const segundo = await registroCrudo();
    expect(primero.valor.iv).toHaveLength(12);
    expect(Array.from(segundo.valor.iv)).not.toEqual(Array.from(primero.valor.iv));
    expect(Array.from(segundo.valor.datos)).not.toEqual(Array.from(primero.valor.datos));
  });

  it('el valor en claro no aparece en lo guardado en IndexedDB', async () => {
    await guardar(TABLA, ID, { nota: MARCA });
    const registros = await leerRegistrosCrudos();
    const volcado = JSON.stringify(registros, (_k, v: unknown) =>
      ArrayBuffer.isView(v) ? Array.from(v as Uint8Array).join(',') : v,
    );
    const bytes = new Uint8Array((registros[0].valor as { datos: Uint8Array }).datos);
    expect(volcado).not.toContain(MARCA);
    expect(new TextDecoder().decode(bytes)).not.toContain(MARCA);
    expect(Object.keys(registros[0].valor as object).sort()).toEqual(['datos', 'iv', 'v']);
  });

  it('la clave local no es extraíble', async () => {
    const clave = await obtenerClaveLocal();
    expect(clave.extractable).toBe(false);
    expect(clave.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 });
    await expect(crypto.subtle.exportKey('raw', clave)).rejects.toThrow();
  });

  it('reutiliza la misma clave entre lecturas (la que quedó en IndexedDB)', async () => {
    await guardar(TABLA, ID, { n: 1 });
    // Simula recargar la página: la clave en memoria se pierde pero la de IndexedDB sigue
    const { olvidarClaveEnMemoria } = await import('./claveLocal');
    olvidarClaveEnMemoria();
    expect(await leer(TABLA, ID)).toEqual({ n: 1 });
  });

  it.each([
    ['del texto cifrado', (r: { datos: Uint8Array }) => { r.datos[0] ^= 1; }],
    ['del tag de autenticación', (r: { datos: Uint8Array }) => { r.datos[r.datos.length - 1] ^= 1; }],
    ['del IV', (r: { iv: Uint8Array }) => { r.iv[0] ^= 1; }],
  ])('un byte alterado %s se trata como inexistente y se elimina', async (_nombre, alterar) => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await guardar(TABLA, ID, { nota: MARCA });
    const { clave, valor } = await registroCrudo();
    alterar(valor as never);
    await escribirRegistroCrudo(clave, valor);

    expect(await leer(TABLA, ID)).toBeUndefined();
    expect(await registroCrudo()).toBeUndefined();
    expect(aviso).toHaveBeenCalledTimes(1);
    expect(String(aviso.mock.calls[0][0])).not.toContain(MARCA);
  });

  it('un registro copiado a otro id o a otra tabla no se descifra', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await guardar(TABLA, ID, { nota: MARCA });
    const { valor } = await registroCrudo();
    await escribirRegistroCrudo([TABLA, ID_2], valor);
    await escribirRegistroCrudo(['otra-tabla', ID], valor);

    expect(await leer(TABLA, ID_2)).toBeUndefined();
    expect(await leer('otra-tabla', ID)).toBeUndefined();
    expect(await leer(TABLA, ID)).toEqual({ nota: MARCA });
  });

  it('un registro cifrado con otra clave no se descifra', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const otraClave = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const datos = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(JSON.stringify([TABLA, ID])) },
      otraClave,
      new TextEncoder().encode(JSON.stringify({ n: 1 })),
    );
    await guardar(TABLA, ID_2, { n: 2 }); // crea la base y la clave local
    await escribirRegistroCrudo([TABLA, ID], { v: 1, iv, datos: new Uint8Array(datos) });
    expect(await leer(TABLA, ID)).toBeUndefined();
  });

  it.each([
    ['versión de formato desconocida', { v: 99 }],
    ['forma inesperada', 'texto-suelto'],
    ['IV de longitud incorrecta', { v: 1, iv: new Uint8Array(3), datos: new Uint8Array(8) }],
  ])('un registro con %s se descarta sin reventar', async (_nombre, crudo) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await guardar(TABLA, ID_2, { n: 2 });
    await escribirRegistroCrudo([TABLA, ID], crudo);
    expect(await leer(TABLA, ID)).toBeUndefined();
    expect(await registroCrudo()).toBeUndefined();
  });

  it('listar devuelve solo los registros legibles de la tabla y descarta los dañados', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await guardar(TABLA, ID, { n: 1 });
    await guardar(TABLA, ID_2, { n: 2 });
    await guardar('otra-tabla', ID, { n: 3 });
    await escribirRegistroCrudo([TABLA, '00000000-0000-4000-8000-000000000003'], { v: 99 });

    const valores = await listar<{ n: number }>(TABLA);
    expect(valores.map((v) => v.n).sort()).toEqual([1, 2]);
    expect((await leerRegistrosCrudos()).map((r) => r.clave.toString()).sort()).toEqual([
      `${TABLA},${ID}`, `${TABLA},${ID_2}`, `otra-tabla,${ID}`,
    ].sort());
  });

  it('eliminar quita el registro y no falla si no existe', async () => {
    await guardar(TABLA, ID, { n: 1 });
    await eliminar(TABLA, ID);
    expect(await leer(TABLA, ID)).toBeUndefined();
    await expect(eliminar(TABLA, ID)).resolves.toBeUndefined();
  });

  it('rechaza tabla o id vacíos', async () => {
    await expect(guardar('', ID, 1)).rejects.toThrow(TypeError);
    await expect(leer(TABLA, '')).rejects.toThrow(TypeError);
    await expect(listar('')).rejects.toThrow(TypeError);
    await expect(eliminar('', '')).rejects.toThrow(TypeError);
  });

  it('dos usos simultáneos en el primer arranque comparten una sola clave', async () => {
    await Promise.all([guardar(TABLA, ID, { n: 1 }), guardar(TABLA, ID_2, { n: 2 })]);
    expect(await leer(TABLA, ID)).toEqual({ n: 1 });
    expect(await leer(TABLA, ID_2)).toEqual({ n: 2 });
  });
});
