import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registroMetricas } from '../metricas/metricas';
import { ConexionAmqp, PropiedadesMensaje } from './amqp';
import { EXCHANGE_EVENTOS, TIPO_FALTA_REGISTRADA, TIPO_PROMEDIO_BAJO } from './eventos';
import { aMensaje, ESPERA_APAGADO_MS, esperaTrasFallo, PublicadorOutbox, PuertosOutbox } from './publicador-outbox.service';

const ID_1 = '11111111-1111-4111-8111-111111111111';
const ID_2 = '22222222-2222-4222-8222-222222222222';
const URL_CON_CLAVE = 'amqp://usuario:clave-secreta-de-prueba@rabbit:5672/%2F';
const CUERPO = { estudianteId: 'e1', representanteId: 'r1', periodo: '2026-2027-T1', representante: 'Luis Gómez', estudiante: 'Ana Pérez', materia: 'Matemática' };
const creadoEn = new Date('2026-10-05T12:00:00Z');

const fila = (id: string, extra: Record<string, unknown> = {}) => ({ id, tipo: TIPO_PROMEDIO_BAJO, payload: CUERPO, creadoEn, ...extra });

function armar(opciones: { url?: string | null; filas?: unknown[]; lote?: number; publicar?: () => Promise<void>; lider?: boolean } = {}) {
  const publicaciones: { exchange: string; clave: string; contenido: Buffer; propiedades: PropiedadesMensaje }[] = [];
  const eventos: string[] = [];
  const canal = {
    publicar: vi.fn(async (exchange: string, clave: string, contenido: Buffer, propiedades: PropiedadesMensaje) => {
      eventos.push(`publicar:${propiedades.messageId}`);
      await opciones.publicar?.();
      publicaciones.push({ exchange, clave, contenido, propiedades });
    }),
  };
  const conexion: ConexionAmqp = { canal, cerrar: vi.fn(async () => undefined), alPerderse: vi.fn() };
  const conectar = vi.fn(async () => conexion);
  const cerradura = { adquirir: vi.fn(async () => opciones.lider ?? true), esLider: vi.fn(() => opciones.lider ?? true), liberar: vi.fn(async () => undefined) };
  const puertos: PuertosOutbox = { conectar, crearCerradura: () => cerradura };
  const prisma = {
    outbox: {
      findMany: vi.fn(async () => opciones.filas ?? []),
      updateMany: vi.fn(async ({ where }: { where: { id: string } }) => {
        eventos.push(`marcar:${where.id}`);
        return { count: 1 };
      }),
      count: vi.fn(async () => 0),
    },
  };
  const rabbitmq = { url: opciones.url === null ? undefined : (opciones.url ?? URL_CON_CLAVE), intervaloMs: 2000, lote: opciones.lote ?? 50 };
  const config = { getOrThrow: () => rabbitmq, get: () => 'postgresql://usuario:otra-clave@bd:5432/db' } as unknown as ConfigService;
  const servicio = new PublicadorOutbox(prisma as never, config, puertos);
  return { servicio, prisma, canal, conexion, conectar, cerradura, publicaciones, eventos };
}

async function valorMetrica(nombre: string, resultado?: string): Promise<number> {
  const metrica = (await registroMetricas.getMetricsAsJSON()).find((m) => m.name === nombre);
  const valores = (metrica?.values ?? []) as { value: number; labels: Record<string, string> }[];
  return valores.find((v) => resultado === undefined || v.labels.resultado === resultado)?.value ?? 0;
}

describe('esperaTrasFallo', () => {
  it('crece de 1 s a 30 s y se queda en 30 s', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 20].map(esperaTrasFallo)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });
});

describe('aMensaje', () => {
  it('lleva clave de enrutamiento = tipo, messageId = id de la fila y propiedades persistentes', () => {
    const mensaje = aMensaje(fila(ID_1, { tipo: TIPO_FALTA_REGISTRADA }));

    expect(mensaje?.clave).toBe(TIPO_FALTA_REGISTRADA);
    expect(mensaje?.propiedades).toEqual({ messageId: ID_1, contentType: 'application/json', deliveryMode: 2, timestamp: Math.floor(creadoEn.getTime() / 1000) });
    expect(JSON.parse(mensaje?.contenido.toString() ?? '')).toEqual(CUERPO);
  });

  it.each([
    ['tipo desconocido', fila(ID_1, { tipo: 'otro.evento' })],
    ['cuerpo que no es un objeto', fila(ID_1, { payload: 'texto' })],
    ['cuerpo nulo', fila(ID_1, { payload: null })],
    ['cuerpo que es una lista', fila(ID_1, { payload: [1] })],
    ['cuerpo de más de 60 KB', fila(ID_1, { payload: { materia: 'x'.repeat(61 * 1024) } })],
  ])('rechaza %s', (_motivo, entrada) => {
    expect(aMensaje(entrada)).toBeNull();
  });
});

describe('PublicadorOutbox', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('publica con los metadatos del contrato y marca publicado solo después del ack', async () => {
    const { servicio, prisma, publicaciones, eventos } = armar({ filas: [fila(ID_1), fila(ID_2)] });

    const espera = await servicio.ejecutarPasada();

    expect(espera).toBe(2000);
    expect(publicaciones).toHaveLength(2);
    expect(publicaciones[0]).toMatchObject({
      exchange: EXCHANGE_EVENTOS,
      clave: TIPO_PROMEDIO_BAJO,
      propiedades: { messageId: ID_1, contentType: 'application/json', deliveryMode: 2 },
    });
    expect(JSON.parse(publicaciones[0].contenido.toString())).toEqual(CUERPO);
    expect(eventos).toEqual([`publicar:${ID_1}`, `marcar:${ID_1}`, `publicar:${ID_2}`, `marcar:${ID_2}`]);
    expect(prisma.outbox.updateMany).toHaveBeenCalledWith({ where: { id: ID_1, publicadoEn: null }, data: { publicadoEn: expect.any(Date) } });
  });

  it('lee un lote acotado y ordenado por creadoEn', async () => {
    const { servicio, prisma } = armar({ lote: 7 });

    await servicio.ejecutarPasada();

    expect(prisma.outbox.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { publicadoEn: null }, take: 7, orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }] }));
  });

  it('con el lote lleno vuelve a pasar de inmediato', async () => {
    const { servicio } = armar({ filas: [fila(ID_1), fila(ID_2)], lote: 2 });

    expect(await servicio.ejecutarPasada()).toBe(0);
  });

  it('no marca publicado si el broker rechaza y reintenta con backoff', async () => {
    const { servicio, prisma, conexion } = armar({ filas: [fila(ID_1), fila(ID_2)], publicar: () => Promise.reject(new Error('nack')) });

    expect(await servicio.ejecutarPasada()).toBe(1000);
    expect(await servicio.ejecutarPasada()).toBe(2000);
    expect(await servicio.ejecutarPasada()).toBe(4000);
    expect(prisma.outbox.updateMany).not.toHaveBeenCalled();
    expect(conexion.cerrar).toHaveBeenCalledTimes(3);
  });

  it('se reconecta tras un fallo y reinicia el backoff al tener éxito', async () => {
    const { servicio, conectar, conexion } = armar({ filas: [fila(ID_1)] });
    conectar.mockRejectedValueOnce(Object.assign(new Error('conexión'), { code: 'ECONNREFUSED' })).mockResolvedValue(conexion);

    expect(await servicio.ejecutarPasada()).toBe(1000);
    expect(await servicio.ejecutarPasada()).toBe(2000);
    expect(conectar).toHaveBeenCalledTimes(2);

    // un nuevo fallo vuelve a empezar en 1 s
    conexion.canal.publicar = vi.fn().mockRejectedValue(new Error('nack'));
    expect(await servicio.ejecutarPasada()).toBe(1000);
  });

  it('no publica si otra instancia es la que publica', async () => {
    const { servicio, conectar, prisma } = armar({ lider: false, filas: [fila(ID_1)] });

    expect(await servicio.ejecutarPasada()).toBe(2000);
    expect(conectar).not.toHaveBeenCalled();
    expect(prisma.outbox.findMany).not.toHaveBeenCalled();
  });

  it('una fila imposible de publicar no bloquea a las demás ni se reintenta', async () => {
    const { servicio, prisma, publicaciones } = armar({ filas: [fila(ID_1, { tipo: 'otro.evento' }), fila(ID_2)] });

    await servicio.ejecutarPasada();
    await servicio.ejecutarPasada();

    expect(publicaciones.map((p) => p.propiedades.messageId)).toEqual([ID_2, ID_2]);
    expect(prisma.outbox.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { publicadoEn: null, id: { notIn: [ID_1] } } }));
  });

  it('queda desactivado sin RABBITMQ_URL: no conecta y lo informa sin error', async () => {
    const { servicio, conectar, cerradura } = armar({ url: null });

    servicio.onModuleInit();
    await servicio.onModuleDestroy();

    expect(conectar).not.toHaveBeenCalled();
    expect(cerradura.adquirir).not.toHaveBeenCalled();
    expect(Logger.prototype.log).toHaveBeenCalledWith(expect.stringContaining('desactivado'));
    expect(Logger.prototype.error).not.toHaveBeenCalled();
  });

  it('el ciclo de vida arranca el sondeo, publica y se detiene limpio', async () => {
    const { servicio, publicaciones, conexion, cerradura } = armar({ filas: [fila(ID_1)] });

    servicio.onModuleInit();
    await vi.waitFor(() => expect(publicaciones).toHaveLength(1));
    await servicio.onModuleDestroy();

    expect(conexion.cerrar).toHaveBeenCalled();
    expect(cerradura.liberar).toHaveBeenCalled();
  });

  it('no registra la URL ni el cuerpo del evento, ni siquiera en los errores', async () => {
    const { servicio, conectar } = armar({ filas: [fila(ID_1), fila(ID_2, { tipo: 'otro.evento' })] });
    conectar.mockRejectedValue(new Error(`fallo al conectar a ${URL_CON_CLAVE}`));
    await servicio.ejecutarPasada();
    const otro = armar({ filas: [fila(ID_1, { tipo: 'otro.evento' })] });
    await otro.servicio.ejecutarPasada();

    const registrado = JSON.stringify([
      vi.mocked(Logger.prototype.log).mock.calls,
      vi.mocked(Logger.prototype.warn).mock.calls,
      vi.mocked(Logger.prototype.error).mock.calls,
    ]);
    expect(registrado).not.toContain('clave-secreta-de-prueba');
    expect(registrado).not.toContain('otra-clave');
    expect(registrado).not.toContain('Luis');
    expect(registrado).not.toContain('Ana');
  });

  it('cuenta publicados y errores sin etiquetas con datos', async () => {
    const antes = await valorMetrica('aulaconecta_outbox_eventos_total', 'publicado');
    const { servicio } = armar({ filas: [fila(ID_1)] });

    await servicio.ejecutarPasada();

    expect(await valorMetrica('aulaconecta_outbox_eventos_total', 'publicado')).toBe(antes + 1);
  });

  it('suelta el bloqueo tras 3 fallos seguidos para que otra instancia lo tome', async () => {
    const { servicio, cerradura } = armar({ filas: [fila(ID_1)], publicar: () => Promise.reject(new Error('nack')) });

    await servicio.ejecutarPasada();
    await servicio.ejecutarPasada();
    expect(cerradura.liberar).not.toHaveBeenCalled();
    await servicio.ejecutarPasada();

    expect(cerradura.liberar).toHaveBeenCalledTimes(1);
  });

  it('si falla el conteo de pendientes no cierra la conexión ni aplica backoff', async () => {
    const { servicio, prisma, conexion } = armar({ filas: [fila(ID_1)] });
    prisma.outbox.count.mockRejectedValue(new Error('base caída'));

    expect(await servicio.ejecutarPasada()).toBe(2000);
    expect(conexion.cerrar).not.toHaveBeenCalled();
  });

  it('actualiza los pendientes también cuando falla la publicación', async () => {
    const { servicio, prisma } = armar({ filas: [fila(ID_1)], publicar: () => Promise.reject(new Error('nack')) });

    await servicio.ejecutarPasada();

    expect(prisma.outbox.count).toHaveBeenCalled();
  });

  it('corta el lote si el bloqueo cae a mitad', async () => {
    const { servicio, cerradura, publicaciones } = armar({ filas: [fila(ID_1), fila(ID_2)] });
    cerradura.esLider.mockReturnValueOnce(true).mockReturnValue(false);

    await servicio.ejecutarPasada();

    expect(publicaciones.map((p) => p.propiedades.messageId)).toEqual([ID_1]);
  });

  it('el apagado no se cuelga si la pasada en curso nunca termina', async () => {
    vi.useFakeTimers();
    try {
      const { servicio } = armar({ filas: [fila(ID_1)], publicar: () => new Promise<void>(() => undefined) });
      servicio.onModuleInit();
      await vi.advanceTimersByTimeAsync(100);
      const cierre = servicio.onModuleDestroy();
      await vi.advanceTimersByTimeAsync(ESPERA_APAGADO_MS + 100);
      await expect(cierre).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
