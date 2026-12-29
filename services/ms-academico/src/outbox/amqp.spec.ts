import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ connect: vi.fn() }));
vi.mock('amqplib', () => ({ connect: mocks.connect }));

import { acotar, cerrarAcotado, conectarAmqp, TIEMPO_PASO_MS } from './amqp';

const nunca = <T>(): Promise<T> => new Promise<T>(() => undefined);

function conexionFalsa(sobrescribir: Record<string, unknown> = {}) {
  const destruir = vi.fn();
  const canal = { on: vi.fn(), publish: vi.fn(), assertExchange: vi.fn(async () => undefined) };
  const conexion = {
    on: vi.fn(),
    close: vi.fn(async () => undefined),
    createConfirmChannel: vi.fn(async () => canal),
    connection: { stream: { destroy: destruir } },
    ...sobrescribir,
  };
  return { conexion, destruir, canal };
}

describe('amqp: pasos acotados', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    mocks.connect.mockReset();
  });

  it('acotar rechaza y ejecuta la acción al vencer', async () => {
    const alVencer = vi.fn();
    const resultado = acotar(nunca(), 100, 'Paso', alVencer);
    const esperado = expect(resultado).rejects.toThrow('Paso');

    await vi.advanceTimersByTimeAsync(100);

    await esperado;
    expect(alVencer).toHaveBeenCalledOnce();
  });

  it('un close() que nunca resuelve no cuelga el cierre: destruye el socket', async () => {
    const { conexion, destruir } = conexionFalsa({ close: vi.fn(() => nunca()) });
    const cierre = cerrarAcotado(conexion as never);

    await vi.advanceTimersByTimeAsync(TIEMPO_PASO_MS + 10);

    await expect(cierre).resolves.toBeUndefined();
    expect(destruir).toHaveBeenCalled();
  });

  it('un createConfirmChannel que nunca resuelve rechaza, destruye el socket y cierra', async () => {
    const { conexion, destruir } = conexionFalsa({ createConfirmChannel: vi.fn(() => nunca()), close: vi.fn(() => nunca()) });
    mocks.connect.mockResolvedValue(conexion);
    const intento = conectarAmqp('amqp://u:p@h:5672/%2F');
    const esperado = expect(intento).rejects.toThrow('Apertura del canal');

    await vi.advanceTimersByTimeAsync(TIEMPO_PASO_MS * 2 + 10);

    await esperado;
    expect(destruir).toHaveBeenCalled();
  });

  it('un assertExchange que nunca resuelve rechaza a tiempo', async () => {
    const { conexion, canal } = conexionFalsa();
    canal.assertExchange.mockReturnValue(nunca());
    mocks.connect.mockResolvedValue(conexion);
    const intento = conectarAmqp('amqp://u:p@h:5672/%2F');
    const esperado = expect(intento).rejects.toThrow('Declaración del exchange');

    await vi.advanceTimersByTimeAsync(TIEMPO_PASO_MS * 2 + 10);

    await esperado;
  });

  it('el mensaje de error no incluye la URL', async () => {
    const { conexion } = conexionFalsa({ createConfirmChannel: vi.fn(() => nunca()) });
    mocks.connect.mockResolvedValue(conexion);
    const intento = conectarAmqp('amqp://usuario:clave-secreta@h:5672/%2F');
    const esperado = expect(intento).rejects.not.toThrow('clave-secreta');

    await vi.advanceTimersByTimeAsync(TIEMPO_PASO_MS * 2 + 10);

    await esperado;
  });

  it('publish que lanza de forma síncrona rechaza sin dejar temporizadores', async () => {
    const { conexion, canal } = conexionFalsa();
    canal.publish.mockImplementation(() => {
      throw new Error('canal cerrado');
    });
    mocks.connect.mockResolvedValue(conexion);
    const { canal: publicador } = await conectarAmqp('amqp://u:p@h:5672/%2F');

    await expect(publicador.publicar('x', 'y', Buffer.from('{}'), { messageId: 'i', contentType: 'application/json', deliveryMode: 2, timestamp: 1 })).rejects.toThrow('canal cerrado');
    expect(vi.getTimerCount()).toBe(0);
  });
});
