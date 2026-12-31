import { afterEach, describe, expect, it } from 'vitest';
import { borrarDatosLocales } from '../almacenamiento/borrarDatosLocales';
import {
  contarRegistrosPorTabla,
  eliminarRegistroLocal,
  guardarMetadatoSync,
  guardarRegistroLocal,
  leerMetadatoSync,
  leerRegistroLocal,
  limpiarBaseLocalDexie,
  listarRegistrosLocales,
  obtenerBaseLocalDexie,
} from './baseLocalDexie';

describe('baseLocalDexie (almacenamiento local cifrado con Dexie)', () => {
  afterEach(async () => {
    await limpiarBaseLocalDexie();
    await borrarDatosLocales();
  });

  it('guarda, lee, lista y elimina registros cifrados manteniendo solo metadatos no sensibles en Dexie', async () => {
    const payload = {
      estudiante: 'Camila Ficticia',
      notaFinal: 8.75,
      observacion: 'Dato confidencial de prueba',
    };

    await guardarRegistroLocal('calificaciones', 'cal-1', payload);
    await guardarRegistroLocal('tareas', 'tar-1', { titulo: 'Taller 1' });

    const leido = await leerRegistroLocal<typeof payload>(
      'calificaciones',
      'cal-1',
    );
    expect(leido).toEqual(payload);

    const listaCalif =
      await listarRegistrosLocales<typeof payload>('calificaciones');
    expect(listaCalif).toEqual([payload]);

    // El índice de Dexie nunca guarda el contenido sensible en texto plano
    const indices = await obtenerBaseLocalDexie().indiceRegistros.toArray();
    expect(indices).toHaveLength(2);
    const serializado = JSON.stringify(indices);
    expect(serializado).not.toContain('Camila Ficticia');
    expect(serializado).not.toContain('Dato confidencial de prueba');
    expect(serializado).not.toContain('8.75');

    const conteo = await contarRegistrosPorTabla();
    expect(conteo.calificaciones).toBe(1);
    expect(conteo.tareas).toBe(1);
    expect(conteo.asistencias).toBe(0);

    await eliminarRegistroLocal('calificaciones', 'cal-1');
    expect(await leerRegistroLocal('calificaciones', 'cal-1')).toBeUndefined();
    const conteoTrasEliminar = await contarRegistrosPorTabla();
    expect(conteoTrasEliminar.calificaciones).toBe(0);
  });

  it('persiste y limpia cursores de sincronización al cerrar sesión', async () => {
    await guardarMetadatoSync('ultimaDescarga', '2026-12-31T14:00:00Z');
    expect(await leerMetadatoSync('ultimaDescarga')).toBe(
      '2026-12-31T14:00:00Z',
    );
    expect(await leerMetadatoSync('inexistente')).toBeUndefined();

    await limpiarBaseLocalDexie();
    expect(await leerMetadatoSync('ultimaDescarga')).toBeUndefined();
  });
});
