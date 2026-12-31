import { afterEach, describe, expect, it, vi } from 'vitest';
import { borrarDatosLocales } from '../almacenamiento/borrarDatosLocales';
import {
  limpiarBaseLocalDexie,
  obtenerBaseLocalDexie,
} from './baseLocalDexie';
import {
  MAX_OPERACIONES_POR_LOTE,
  actualizarEstadoCambio,
  construirLoteSyncPush,
  contarCambiosPendientes,
  eliminarCambioDeCola,
  encolarCambioOffline,
  listarCambiosPendientes,
  suscribirColaCambios,
  vaciarColaCambios,
} from './colaCambios';

describe('colaCambios (cola local cifrada sin conexión)', () => {
  afterEach(async () => {
    await limpiarBaseLocalDexie();
    await borrarDatosLocales();
    vi.restoreAllMocks();
  });

  it('encola en orden FIFO cifrado sin exponer datos sensibles en Dexie y notifica suscriptores', async () => {
    const oyente = vi.fn();
    const cancelar = suscribirColaCambios(oyente);

    const primero = await encolarCambioOffline({
      operationId: 'op-1',
      entity: 'asistencia',
      entityId: 'asist-1',
      operation: 'CREATE',
      baseVersion: 0,
      changedFields: ['estado'],
      payload: { estado: 'PRESENTE', observacion: 'Dato sensible secreto' },
    });

    await new Promise((r) => setTimeout(r, 10));
    const segundo = await encolarCambioOffline({
      operationId: 'op-2',
      entity: 'calificacion',
      entityId: 'cal-1',
      operation: 'UPDATE',
      baseVersion: 2,
      changedFields: ['notaFinal'],
      payload: { notaFinal: 9.25 },
    });

    expect(oyente).toHaveBeenCalledTimes(2);
    expect(primero.estado).toBe('PENDIENTE');
    expect(segundo.estado).toBe('PENDIENTE');

    const lista = await listarCambiosPendientes();
    expect(lista.map((c) => c.operationId)).toEqual(['op-1', 'op-2']);
    expect(await contarCambiosPendientes()).toBe(2);

    // Verifica que el índice Dexie no exponga el payload en texto plano
    const indices = await obtenerBaseLocalDexie().indiceRegistros.toArray();
    expect(JSON.stringify(indices)).not.toContain('Dato sensible secreto');
    expect(JSON.stringify(indices)).not.toContain('9.25');

    cancelar();
  });

  it('actualiza estado, elimina una operación y vacía la cola', async () => {
    await encolarCambioOffline({
      operationId: 'op-10',
      entity: 'tarea',
      entityId: 'tar-10',
      operation: 'CREATE',
      baseVersion: 0,
      changedFields: ['titulo'],
      payload: { titulo: 'Taller' },
    });
    await encolarCambioOffline({
      operationId: 'op-11',
      entity: 'calificacion',
      entityId: 'cal-11',
      operation: 'UPDATE',
      baseVersion: 1,
      changedFields: ['aporte1'],
      payload: { aporte1: 8.5 },
    });

    const conflicto = await actualizarEstadoCambio(
      'op-10',
      'CONFLICTO',
      'Versión desactualizada',
    );
    expect(conflicto?.estado).toBe('CONFLICTO');
    expect(conflicto?.intentos).toBe(1);
    expect(conflicto?.ultimoError).toBe('Versión desactualizada');
    expect(await actualizarEstadoCambio('inexistente', 'ERROR')).toBeNull();

    // Solo las PENDIENTE entran al lote de sincronización
    const lista = await listarCambiosPendientes();
    const lote = construirLoteSyncPush(lista, 50, 'disp-1');
    expect(lote.deviceId).toBe('disp-1');
    expect(lote.operations.map((o) => o.operationId)).toEqual(['op-11']);

    await eliminarCambioDeCola('op-10');
    expect(await contarCambiosPendientes()).toBe(1);

    await vaciarColaCambios();
    expect(await contarCambiosPendientes()).toBe(0);
  });

  it('limita el lote de sincronización a 50 operaciones por petición', async () => {
    const muchos = Array.from({ length: 65 }, (_, i) => ({
      operationId: `op-${i}`,
      entity: 'asistencia' as const,
      entityId: `e-${i}`,
      operation: 'CREATE' as const,
      baseVersion: 0,
      changedFields: ['estado'],
      payload: { estado: 'PRESENTE' },
      estado: 'PENDIENTE' as const,
      intentos: 0,
      creadoEn: '2026-12-31T14:00:00Z',
      actualizadoEn: '2026-12-31T14:00:00Z',
    }));

    const lote = construirLoteSyncPush(muchos, 100);
    expect(lote.operations).toHaveLength(MAX_OPERACIONES_POR_LOTE);
    expect(lote.deviceId).toBeUndefined();
  });
});
