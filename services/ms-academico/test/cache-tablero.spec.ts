import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { GenericContainer, StartedTestContainer, Wait } from 'testcontainers';
import { CacheTablero } from '../src/cache/cache-tablero.service';
import { consultasCacheTablero } from '../src/metricas/metricas';

// Caché Redis del tablero del Administrador (T1202-A) contra un Redis real con contraseña (Testcontainers).
// Lo que importa además de acelerar el tablero: la caché nunca deja el tablero sin datos (sin Redis, con Redis
// caído o con la clave mal, el tablero se calcula igual) y se puede invalidar sin tocar otras llaves.

const CLAVE = randomUUID();
let redis: StartedTestContainer;
let url: string;
let directo: Redis;
const caches: CacheTablero[] = [];

/** Una caché con la configuración indicada (la misma forma que entrega ConfigService). */
function crearCache(urlRedis: string | undefined, ttlTableroSegundos = 60): CacheTablero {
  const valores: Record<string, unknown> = { 'redis.url': urlRedis, 'redis.ttlTableroSegundos': ttlTableroSegundos };
  const cache = new CacheTablero({ get: (clave: string) => valores[clave] } as unknown as ConfigService);
  caches.push(cache);
  return cache;
}

/** Un cálculo del tablero que cuenta cuántas veces se ejecutó. */
function tablero(valor: object): { calcular: () => Promise<object>; veces: () => number } {
  let veces = 0;
  return {
    calcular: async () => {
      veces += 1;
      return valor;
    },
    veces: () => veces,
  };
}

const contador = async (resultado: string): Promise<number> =>
  (await consultasCacheTablero.get()).values.find((v) => v.labels.resultado === resultado)?.value ?? 0;

beforeAll(async () => {
  redis = await new GenericContainer('redis:8.2.11-alpine')
    .withCommand(['redis-server', '--requirepass', CLAVE, '--save', '', '--appendonly', 'no'])
    .withExposedPorts(6379)
    .withWaitStrategy(Wait.forLogMessage('Ready to accept connections'))
    .start();
  url = `redis://:${CLAVE}@${redis.getHost()}:${redis.getMappedPort(6379)}/0`;
  directo = new Redis(url);
});

afterAll(async () => {
  await Promise.all(caches.map((c) => c.onModuleDestroy()));
  await directo?.quit();
  await redis?.stop();
});

beforeEach(async () => {
  await directo.flushdb();
});

describe('Caché del tablero (Redis)', () => {
  it('sin REDIS_URL calcula el tablero cada vez', async () => {
    const cache = crearCache(undefined);
    const t = tablero({ promedioGeneral: 8.1 });

    expect(await cache.obtener('institucional:todos', t.calcular)).toEqual({ promedioGeneral: 8.1 });
    expect(await cache.obtener('institucional:todos', t.calcular)).toEqual({ promedioGeneral: 8.1 });
    expect(t.veces()).toBe(2);
  });

  it('la segunda consulta sale de la caché, sin volver a calcular, y cuenta un fallo y un acierto', async () => {
    const cache = crearCache(url);
    const t = tablero({ promedioGeneral: 8.1, cursos: [{ cursoId: 'c1', promedio: 7.5, enRiesgo: 2 }] });
    const [fallos, aciertos] = [await contador('fallo'), await contador('acierto')];

    const primero = await cache.obtener('institucional:todos', t.calcular);
    const segundo = await cache.obtener('institucional:todos', t.calcular);

    expect(segundo).toEqual(primero);
    expect(t.veces()).toBe(1);
    expect(await contador('fallo')).toBe(fallos + 1);
    expect(await contador('acierto')).toBe(aciertos + 1);
  });

  it('cada año lectivo tiene su propia entrada', async () => {
    const cache = crearCache(url);

    await cache.obtener('institucional:2026', tablero({ anio: 2026 }).calcular);
    const otro = await cache.obtener('institucional:2027', tablero({ anio: 2027 }).calcular);

    expect(otro).toEqual({ anio: 2027 });
  });

  it('guarda con su vencimiento (REDIS_TTL_TABLERO), nunca para siempre', async () => {
    const cache = crearCache(url, 45);

    await cache.obtener('institucional:todos', tablero({ a: 1 }).calcular);

    const ttl = await directo.ttl('tablero:institucional:todos');
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(45);
  });

  it('al vencer, se vuelve a calcular', async () => {
    const cache = crearCache(url, 1);
    const t = tablero({ a: 1 });

    await cache.obtener('institucional:todos', t.calcular);
    await new Promise((listo) => setTimeout(listo, 1500));
    await cache.obtener('institucional:todos', t.calcular);

    expect(t.veces()).toBe(2);
  });

  it('invalidar borra los tableros guardados y no toca otras llaves de Redis', async () => {
    const cache = crearCache(url);
    const t = tablero({ a: 1 });
    await cache.obtener('institucional:2026', t.calcular);
    await cache.obtener('institucional:2027', t.calcular);
    await directo.set('otra:llave', 'se queda');

    await cache.invalidar();
    await cache.obtener('institucional:2026', t.calcular);

    expect(t.veces()).toBe(3);
    expect(await directo.get('otra:llave')).toBe('se queda');
  });

  it('con la contraseña equivocada, el tablero se calcula igual y se cuenta el error', async () => {
    const cache = crearCache(`redis://:equivocada@${redis.getHost()}:${redis.getMappedPort(6379)}/0`);
    const t = tablero({ a: 1 });
    const errores = await contador('error');

    expect(await cache.obtener('institucional:todos', t.calcular)).toEqual({ a: 1 });
    expect(await contador('error')).toBeGreaterThan(errores);
    expect(await directo.exists('tablero:institucional:todos')).toBe(0);
  });

  it('con Redis caído, el tablero se calcula igual y enseguida', async () => {
    const cache = crearCache('redis://:x@127.0.0.1:1/0');
    const t = tablero({ a: 1 });
    const inicio = Date.now();

    expect(await cache.obtener('institucional:todos', t.calcular)).toEqual({ a: 1 });
    await cache.invalidar();
    expect(Date.now() - inicio).toBeLessThan(3000);
  });
});
