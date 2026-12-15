import { afterEach, describe, expect, it, vi } from 'vitest';
import { cargarConfiguracion } from './configuracion';

// Configuración de métricas y caché (T1202-A)
describe('cargarConfiguracion: métricas y caché del tablero', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('por defecto: métricas en el puerto interno 9464, sin Redis y TTL de 60 s', () => {
    vi.stubEnv('METRICAS_PUERTO', '');
    vi.stubEnv('REDIS_URL', '');
    vi.stubEnv('REDIS_TTL_TABLERO', '');
    delete process.env.METRICAS_PUERTO;
    delete process.env.REDIS_TTL_TABLERO;

    expect(cargarConfiguracion()).toMatchObject({ metricasPuerto: 9464, redis: { url: undefined, ttlTableroSegundos: 60 } });
  });

  it('lee REDIS_URL, REDIS_TTL_TABLERO y METRICAS_PUERTO (-1 apaga las métricas)', () => {
    vi.stubEnv('REDIS_URL', 'redis://:clave@redis:6379/0');
    vi.stubEnv('REDIS_TTL_TABLERO', '120');
    vi.stubEnv('METRICAS_PUERTO', '-1');

    expect(cargarConfiguracion()).toMatchObject({ metricasPuerto: -1, redis: { url: 'redis://:clave@redis:6379/0', ttlTableroSegundos: 120 } });
  });

  it.each(['abc', '-2', '70000'])('rechaza METRICAS_PUERTO=%s', (valor) => {
    vi.stubEnv('METRICAS_PUERTO', valor);

    expect(() => cargarConfiguracion()).toThrow('METRICAS_PUERTO no es un puerto válido');
  });

  it.each(['0', '-5', 'mucho'])('rechaza REDIS_TTL_TABLERO=%s', (valor) => {
    vi.stubEnv('REDIS_TTL_TABLERO', valor);

    expect(() => cargarConfiguracion()).toThrow('REDIS_TTL_TABLERO');
  });
});
