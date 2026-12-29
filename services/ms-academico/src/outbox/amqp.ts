import * as amqplib from 'amqplib';
import { EXCHANGE_EVENTOS } from './eventos';

// Adaptador de amqplib para el publicador de la outbox (T1223-M). Aísla la biblioteca: el publicador solo conoce
// estos puertos y sus pruebas unitarias usan un canal falso.

export const TIEMPO_CONEXION_MS = 10_000;
export const TIEMPO_CONFIRMACION_MS = 10_000;
const LATIDO_SEGUNDOS = 30;
/** Tope de cada paso de apertura y de cierre: amqplib solo responde el cierre al recibir CloseOk y, si el socket muere antes, nunca resuelve. */
export const TIEMPO_PASO_MS = 4000;

/** Espera `promesa` hasta `ms`; al vencer ejecuta `alVencer` (destruir el socket) y rechaza. */
export async function acotar<T>(promesa: Promise<T>, ms: number, motivo: string, alVencer?: () => void): Promise<T> {
  let temporizador: NodeJS.Timeout | undefined;
  const vencimiento = new Promise<never>((_, rechazar) => {
    temporizador = setTimeout(() => {
      alVencer?.();
      rechazar(new Error(`${motivo}: sin respuesta a tiempo.`));
    }, ms);
  });
  try {
    return await Promise.race([promesa, vencimiento]);
  } finally {
    clearTimeout(temporizador);
  }
}

/** Corta el socket de la conexión de amqplib (no hay API pública para ello). */
function destruirSocket(conexion: amqplib.ChannelModel): void {
  (conexion as unknown as { connection?: { stream?: { destroy(): void } } }).connection?.stream?.destroy();
}

/** Cierre acotado: si no llega CloseOk a tiempo se destruye el socket y se descarta la conexión. */
export async function cerrarAcotado(conexion: amqplib.ChannelModel, ms = TIEMPO_PASO_MS): Promise<void> {
  await acotar(conexion.close(), ms, 'Cierre de la conexión AMQP', () => destruirSocket(conexion)).catch(() => destruirSocket(conexion));
}

export interface PropiedadesMensaje {
  messageId: string;
  contentType: string;
  /** 2 = persistente */
  deliveryMode: number;
  /** Segundos desde 1970 (AMQP) */
  timestamp: number;
}

export interface CanalPublicacion {
  /** Resuelve solo con el ack del broker. Rechaza si lo rechaza, no hay cola enlazada o vence el tiempo. */
  publicar(exchange: string, clave: string, contenido: Buffer, propiedades: PropiedadesMensaje): Promise<void>;
}

export interface ConexionAmqp {
  canal: CanalPublicacion;
  cerrar(): Promise<void>;
  /** Avisa una sola vez cuando la conexión o el canal se pierden. */
  alPerderse(avisar: () => void): void;
}

export type ConectarAmqp = (url: string) => Promise<ConexionAmqp>;

/** Nada se publica si el broker no tiene a dónde enrutar el mensaje: así no se pierde un evento sin cola enlazada. */
export class SinRutaError extends Error {
  constructor() {
    super('El broker no encontró una cola enlazada para el evento.');
    this.name = 'SinRutaError';
  }
}

/** El latido va en la URL (así lo lee amqplib) y se respeta uno ya indicado. */
function conLatido(url: string): string {
  const destino = new URL(url);
  if (!destino.searchParams.has('heartbeat')) {
    destino.searchParams.set('heartbeat', String(LATIDO_SEGUNDOS));
  }
  return destino.toString();
}

class CanalConfirmado implements CanalPublicacion {
  private devuelto = false;

  constructor(private readonly canal: amqplib.ConfirmChannel) {
    // Con mandatory, el broker devuelve (basic.return) lo que no puede enrutar y después lo confirma igual
    canal.on('return', () => {
      this.devuelto = true;
    });
  }

  publicar(exchange: string, clave: string, contenido: Buffer, propiedades: PropiedadesMensaje): Promise<void> {
    this.devuelto = false;
    return new Promise<void>((resolver, rechazar) => {
      const vencimiento = setTimeout(() => rechazar(new Error('El broker no confirmó el evento a tiempo.')), TIEMPO_CONFIRMACION_MS);
      try {
        this.canal.publish(exchange, clave, contenido, { ...propiedades, mandatory: true }, (error) => {
          clearTimeout(vencimiento);
          if (error) {
            rechazar(error);
          } else if (this.devuelto) {
            rechazar(new SinRutaError());
          } else {
            resolver();
          }
        });
      } catch (error) {
        // publish puede lanzar de forma síncrona (canal cerrado): sin esto el temporizador quedaría vivo
        clearTimeout(vencimiento);
        rechazar(error);
      }
    });
  }
}

export const conectarAmqp: ConectarAmqp = async (url) => {
  const conexion = await acotar(amqplib.connect(conLatido(url), { timeout: TIEMPO_CONEXION_MS }), TIEMPO_CONEXION_MS + TIEMPO_PASO_MS, 'Conexión AMQP');
  let avisar: (() => void) | undefined;
  const perdida = (): void => avisar?.();
  // Sin escuchar 'error' un corte tumbaría el proceso
  conexion.on('error', () => undefined);
  conexion.on('close', perdida);
  const cortar = (): void => destruirSocket(conexion);
  try {
    const canal = await acotar(conexion.createConfirmChannel(), TIEMPO_PASO_MS, 'Apertura del canal', cortar);
    canal.on('error', () => undefined);
    canal.on('close', perdida);
    // Idempotente: mismos argumentos que declara el consumidor
    await acotar(canal.assertExchange(EXCHANGE_EVENTOS, 'topic', { durable: true }), TIEMPO_PASO_MS, 'Declaración del exchange', cortar);
    return {
      canal: new CanalConfirmado(canal),
      cerrar: () => cerrarAcotado(conexion),
      alPerderse: (callback) => {
        avisar = callback;
      },
    };
  } catch (error) {
    await cerrarAcotado(conexion);
    throw error;
  }
};
