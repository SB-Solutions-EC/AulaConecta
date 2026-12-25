import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request, { Response } from 'supertest';
import { tokenValido } from './tokens';
import { construirMundoCalificaciones, MundoCalificaciones } from './verificar-calificaciones';
import { ObtenerServidor } from './verificar-endpoint';

// Piezas compartidas por la suite de seguridad de la sincronización (T1231-A): enviar a /sync/push y /sync/pull,
// armar operaciones, leer el estado del servidor por pull y normalizar los dos modos de informar un conflicto
// que admite el contrato (200 con results[].status = CONFLICT, o 409 con el cuerpo ConflictoSincronizacion).

/** El escenario de la suite de calificaciones: tres docentes (A1, A2, B1), un estudiante con su representante y otro curso. */
export type MundoSincronizacion = MundoCalificaciones;

export const construirMundoSincronizacion = (servidor: Server): Promise<MundoSincronizacion> => construirMundoCalificaciones(servidor, 0);

export const ADMIN = `Bearer ${tokenValido(['ADMIN'])}`;
export const SECRETARIA = `Bearer ${tokenValido(['SECRETARIA'])}`;
export const docenteSinPersona = (): string => `Bearer ${tokenValido(['DOCENTE'], { sub: randomUUID() })}`;

export type Json = Record<string, any>;

export interface Envio {
  cuerpo?: unknown;
  /** Cuerpo ya serializado (JSON mal formado, __proto__ literal...). */
  crudo?: string;
  tipo?: string;
  cabeceras?: Record<string, string>;
}

export interface CambioPull {
  entity: string;
  entityId: string;
  operation: string;
  serverVersion: number;
  data: Json;
}

export interface OperacionSync {
  operationId: string;
  entity: string;
  entityId: string;
  operation: string;
  baseVersion: number;
  changedFields: string[];
  payload: Json;
}

export interface ContextoSync {
  mundo: () => MundoSincronizacion;
  /** token: valor completo de Authorization (undefined: sin cabecera). */
  push: (token: string | undefined, envio?: Envio) => Promise<Response>;
  pull: (token: string | undefined, consulta?: string) => Promise<Response>;
  /** Todo lo que ve la cuenta, página por página con el cursor (límite 500). */
  leer: (token: string) => Promise<CambioPull[]>;
  cambioDe: (token: string, entityId: string) => Promise<CambioPull | undefined>;
  /** Envía una operación como el docente y exige 200 SYNCED. */
  sincronizar: (token: string, operacion: OperacionSync) => Promise<Json>;
}

const PAGINAS_MAXIMAS = 200;

export function crearContexto(obtener: ObtenerServidor, mundo: () => MundoSincronizacion): ContextoSync {
  const enviar = (metodo: 'get' | 'post', ruta: string, token: string | undefined, envio: Envio = {}): Promise<Response> => {
    let peticion = request(obtener())[metodo](ruta);
    if (token !== undefined) {
      peticion = peticion.set('Authorization', token);
    }
    for (const [nombre, valor] of Object.entries(envio.cabeceras ?? {})) {
      peticion = peticion.set(nombre, valor);
    }
    if (envio.crudo !== undefined) {
      return Promise.resolve(peticion.set('Content-Type', envio.tipo ?? 'application/json').send(envio.crudo));
    }
    return Promise.resolve(envio.cuerpo === undefined ? peticion : peticion.send(envio.cuerpo as object));
  };
  const push: ContextoSync['push'] = (token, envio) => enviar('post', '/sync/push', token, envio);
  const pull: ContextoSync['pull'] = (token, consulta = '') => enviar('get', `/sync/pull${consulta}`, token);

  const leer: ContextoSync['leer'] = async (token) => {
    const cambios: CambioPull[] = [];
    let cursor: string | undefined;
    for (let pagina = 0; pagina < PAGINAS_MAXIMAS; pagina++) {
      const respuesta = await pull(token, `?limit=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
      if (!respuesta.body.changes.length) {
        return cambios;
      }
      cambios.push(...(respuesta.body.changes as CambioPull[]));
      cursor = respuesta.body.nextCursor as string;
    }
    throw new Error('El pull no termina: el cursor no avanza');
  };

  return {
    mundo,
    push,
    pull,
    leer,
    cambioDe: async (token, entityId) => (await leer(token)).find((c) => c.entityId === entityId),
    sincronizar: async (token, operacion) => {
      const respuesta = await push(token, { cuerpo: lote(operacion) });
      expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
      expect(respuesta.body.results[0], respuesta.text.slice(0, 300)).toMatchObject({ operationId: operacion.operationId, status: 'SYNCED' });
      return respuesta.body.results[0] as Json;
    },
  };
}

/** Una operación válida: CREATE de una tarea en la asignación A1 (la del docente de la materia). */
export function operacion(m: MundoSincronizacion, cambios: Partial<OperacionSync> = {}): OperacionSync {
  return {
    operationId: randomUUID(),
    entity: 'tarea',
    entityId: randomUUID(),
    operation: 'CREATE',
    baseVersion: 0,
    changedFields: ['titulo'],
    payload: { asignacionId: m.asignacionA1, titulo: `Tarea ${randomUUID()}` },
    ...cambios,
  };
}

/** UPDATE de la misma entidad, con el título y la versión base indicados. */
export function modificacion(m: MundoSincronizacion, creada: OperacionSync, baseVersion: number, titulo: string): OperacionSync {
  return operacion(m, {
    entity: creada.entity,
    entityId: creada.entityId,
    operation: 'UPDATE',
    baseVersion,
    payload: { ...creada.payload, titulo },
  });
}

export const lote = (...operations: unknown[]): { operations: unknown[] } => ({ operations });

export interface ResultadoNormalizado {
  status: 'SYNCED' | 'CONFLICT' | 'FAILED';
  serverVersion: number | null;
  conflicto?: Json;
}

/**
 * Resultado de una operación venga como venga: dentro de results (200) o como 409 de una operación individual.
 * undefined: el lote entero fue rechazado (4xx) y no hay resultado por operación.
 */
export function resultadoDe(respuesta: Response, operationId: string): ResultadoNormalizado | undefined {
  if (respuesta.status === 409 && respuesta.body?.status === 'CONFLICT') {
    return { status: 'CONFLICT', serverVersion: respuesta.body.serverVersion, conflicto: respuesta.body };
  }
  if (respuesta.status !== 200) {
    return undefined;
  }
  const resultado = (respuesta.body.results as Json[]).find((r) => r.operationId === operationId);
  return resultado && { status: resultado.status, serverVersion: resultado.serverVersion, conflicto: resultado.conflict };
}

/** La operación NO se aplicó: el lote se rechazó o su resultado no es SYNCED. */
export function noAplicada(respuesta: Response, operationId: string): boolean {
  return resultadoDe(respuesta, operationId)?.status !== 'SYNCED';
}

export const idsDe = (cambios: CambioPull[]): Set<string> => new Set(cambios.map((c) => c.entityId));
