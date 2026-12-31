import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  aplicarActualizacionSw,
  registrarServiceWorker,
  reiniciarReferenciaSw,
  solicitarLimpiezaCachesSw,
} from './registroServiceWorker';

describe('registroServiceWorker', () => {
  afterEach(() => {
    reiniciarReferenciaSw();
    vi.restoreAllMocks();
  });

  it('devuelve NO_SOPORTADO cuando el navegador no expone serviceWorker', async () => {
    const original = navigator.serviceWorker;
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: undefined,
    });
    // Elimina temporalmente la propiedad para simular ausencia de soporte
    delete (navigator as unknown as Record<string, unknown>).serviceWorker;

    try {
      const resultado = await registrarServiceWorker();
      expect(resultado).toEqual({ estado: 'NO_SOPORTADO' });
      expect(aplicarActualizacionSw()).toBe(false);
      expect(await solicitarLimpiezaCachesSw()).toBe(false);
    } finally {
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: original,
      });
    }
  });

  it('registra el Service Worker, notifica actualización en espera y permite borrar cachés', async () => {
    const listeners: Record<string, () => void> = {};
    const wbMock = {
      addEventListener: vi.fn((evento: string, cb: () => void) => {
        listeners[evento] = cb;
      }),
      register: vi.fn().mockResolvedValue(undefined),
      messageSkipWaiting: vi.fn(),
      messageSW: vi.fn().mockResolvedValue(undefined),
    };

    const original = navigator.serviceWorker;
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: null },
    });

    const alActualizar = vi.fn();
    try {
      const resultado = await registrarServiceWorker({
        urlScript: '/sw.js',
        alActualizacionDisponible: alActualizar,
        crearWorkbox: () => wbMock,
      });

      expect(resultado).toEqual({ estado: 'REGISTRADO' });
      expect(wbMock.register).toHaveBeenCalledTimes(1);

      listeners.waiting?.();
      expect(alActualizar).toHaveBeenCalledTimes(1);

      expect(aplicarActualizacionSw()).toBe(true);
      expect(wbMock.messageSkipWaiting).toHaveBeenCalledTimes(1);

      expect(await solicitarLimpiezaCachesSw()).toBe(true);
      expect(wbMock.messageSW).toHaveBeenCalledWith({ type: 'BORRAR_CACHES' });
    } finally {
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: original,
      });
    }
  });

  it('devuelve ERROR sin lanzar excepciones cuando falla el registro', async () => {
    const original = navigator.serviceWorker;
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: null },
    });

    try {
      const resultado = await registrarServiceWorker({
        crearWorkbox: () => ({
          addEventListener: vi.fn(),
          register: vi.fn().mockRejectedValue(new Error('Fallo de red')),
          messageSkipWaiting: vi.fn(),
          messageSW: vi.fn(),
        }),
      });
      expect(resultado).toEqual({ estado: 'ERROR', mensaje: 'Fallo de red' });
    } finally {
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: original,
      });
    }
  });
});
