import {
  eliminarRegistroLocal,
  guardarRegistroLocal,
  leerRegistroLocal,
  listarRegistrosLocales,
} from './baseLocalDexie';

export type EntidadSincronizable =
  | 'asistencia'
  | 'calificacion'
  | 'planificacion'
  | 'tarea'
  | 'entrega'
  | 'comportamiento';

export type TipoOperacionOffline = 'CREATE' | 'UPDATE' | 'DELETE_LOGICAL';

export type EstadoCambioLocal = 'PENDIENTE' | 'CONFLICTO' | 'ERROR';

export interface OperacionSyncPush {
  operationId: string;
  entity: EntidadSincronizable;
  entityId: string;
  operation: TipoOperacionOffline;
  baseVersion: number;
  changedFields: string[];
  payload: Record<string, unknown>;
}

export interface SolicitudSyncPush {
  deviceId?: string;
  operations: OperacionSyncPush[];
}

export interface CambioEnCola extends OperacionSyncPush {
  estado: EstadoCambioLocal;
  intentos: number;
  creadoEn: string;
  actualizadoEn: string;
  ultimoError?: string;
}

export interface SolicitudEncolarCambio {
  operationId?: string;
  entity: EntidadSincronizable;
  entityId: string;
  operation: TipoOperacionOffline;
  baseVersion: number;
  changedFields: string[];
  payload: Record<string, unknown>;
}

export const MAX_OPERACIONES_POR_LOTE = 50;

type OyenteCola = () => void;
const oyentes = new Set<OyenteCola>();

function notificarCambios(): void {
  for (const oyente of oyentes) {
    oyente();
  }
}

function generarUuidOperacion(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `op-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

/**
 * Permite suscribirse a cambios en la cola local para actualizar el indicador en tiempo real.
 */
export function suscribirColaCambios(oyente: OyenteCola): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

/**
 * Encola una operación sin conexión cifrada con AES-GCM 256 (RNF-01) y con índice en Dexie.
 */
export async function encolarCambioOffline(
  solicitud: SolicitudEncolarCambio,
): Promise<CambioEnCola> {
  const ahora = new Date().toISOString();
  const operationId = solicitud.operationId?.trim() || generarUuidOperacion();
  const cambio: CambioEnCola = {
    operationId,
    entity: solicitud.entity,
    entityId: solicitud.entityId,
    operation: solicitud.operation,
    baseVersion: solicitud.baseVersion,
    changedFields: [...solicitud.changedFields],
    payload: { ...solicitud.payload },
    estado: 'PENDIENTE',
    intentos: 0,
    creadoEn: ahora,
    actualizadoEn: ahora,
  };

  await guardarRegistroLocal('colaCambios', operationId, cambio);
  notificarCambios();
  return cambio;
}

/**
 * Devuelve todos los cambios locales en orden FIFO (primero en entrar, primero en salir).
 */
export async function listarCambiosPendientes(): Promise<CambioEnCola[]> {
  const lista = await listarRegistrosLocales<CambioEnCola>('colaCambios');
  return [...lista].sort((a, b) => a.creadoEn.localeCompare(b.creadoEn));
}

/**
 * Devuelve la cantidad total de operaciones almacenadas en la cola local.
 */
export async function contarCambiosPendientes(): Promise<number> {
  const lista = await listarRegistrosLocales<CambioEnCola>('colaCambios');
  return lista.length;
}

/**
 * Actualiza el estado de una operación en cola (por ejemplo tras un conflicto o error de red).
 */
export async function actualizarEstadoCambio(
  operationId: string,
  estado: EstadoCambioLocal,
  ultimoError?: string,
): Promise<CambioEnCola | null> {
  const actual = await leerRegistroLocal<CambioEnCola>(
    'colaCambios',
    operationId,
  );
  if (!actual) {
    return null;
  }

  const actualizado: CambioEnCola = {
    ...actual,
    estado,
    intentos: actual.intentos + 1,
    actualizadoEn: new Date().toISOString(),
    ultimoError: ultimoError ?? actual.ultimoError,
  };
  await guardarRegistroLocal('colaCambios', operationId, actualizado);
  notificarCambios();
  return actualizado;
}

/**
 * Descarta/elimina una operación específica de la cola local.
 */
export async function eliminarCambioDeCola(operationId: string): Promise<void> {
  await eliminarRegistroLocal('colaCambios', operationId);
  notificarCambios();
}

/**
 * Elimina todas las operaciones pendientes de la cola local.
 */
export async function vaciarColaCambios(): Promise<void> {
  const lista = await listarRegistrosLocales<CambioEnCola>('colaCambios');
  await Promise.all(
    lista.map((cambio) =>
      eliminarRegistroLocal('colaCambios', cambio.operationId),
    ),
  );
  notificarCambios();
}

/**
 * Construye un lote listo para enviar a POST /api/academico/sincronizacion/enviar
 * tomando solo operaciones en estado PENDIENTE y respetando el máximo por lote (50).
 */
export function construirLoteSyncPush(
  cambios: ReadonlyArray<CambioEnCola>,
  limite: number = MAX_OPERACIONES_POR_LOTE,
  deviceId?: string,
): SolicitudSyncPush {
  const tope = Math.max(1, Math.min(limite, MAX_OPERACIONES_POR_LOTE));
  const operations: OperacionSyncPush[] = cambios
    .filter((cambio) => cambio.estado === 'PENDIENTE')
    .slice(0, tope)
    .map((cambio) => ({
      operationId: cambio.operationId,
      entity: cambio.entity,
      entityId: cambio.entityId,
      operation: cambio.operation,
      baseVersion: cambio.baseVersion,
      changedFields: [...cambio.changedFields],
      payload: { ...cambio.payload },
    }));

  return deviceId ? { deviceId, operations } : { operations };
}
