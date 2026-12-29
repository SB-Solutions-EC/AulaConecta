import { afterEach, describe, expect, it, vi } from 'vitest';
import { cargarConfiguracion } from './configuracion';

describe('cargarConfiguracion', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('usa el puerto 3000 y Swagger encendido por defecto en desarrollo', () => {
    vi.stubEnv('PORT', '');
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('SWAGGER_HABILITADO', '');
    delete process.env.PORT;
    delete process.env.SWAGGER_HABILITADO;

    expect(cargarConfiguracion()).toMatchObject({ entorno: 'development', puerto: 3000, swaggerHabilitado: true });
  });

  it('apaga Swagger en producción salvo que se pida', () => {
    vi.stubEnv('NODE_ENV', 'production');
    delete process.env.SWAGGER_HABILITADO;

    expect(cargarConfiguracion().swaggerHabilitado).toBe(false);
  });

  it('rechaza un puerto inválido', () => {
    vi.stubEnv('PORT', 'abc');

    expect(() => cargarConfiguracion()).toThrow('PORT no es un puerto válido');
  });

  it('por defecto llama a ms-identidad por la red interna como ms-academico', () => {
    vi.stubEnv('IDENTIDAD_URL', '');
    vi.stubEnv('AULACONECTA_CLIENTE_ID', '');
    vi.stubEnv('AULACONECTA_CLIENTE_SECRETO_ARCHIVO', '');

    expect(cargarConfiguracion().identidad).toEqual({
      url: 'https://ms-identidad:8443',
      clienteId: 'ms-academico',
      secretoArchivo: undefined,
      tiempoMaximoMs: 5000,
    });
  });

  it('toma la URL, el cliente y el archivo del secreto del entorno', () => {
    vi.stubEnv('IDENTIDAD_URL', 'https://identidad.interno:8443/');
    vi.stubEnv('AULACONECTA_CLIENTE_ID', 'ms-otro');
    vi.stubEnv('AULACONECTA_CLIENTE_SECRETO_ARCHIVO', '/run/secrets/identidad/secreto');

    expect(cargarConfiguracion().identidad).toMatchObject({
      url: 'https://identidad.interno:8443',
      clienteId: 'ms-otro',
      secretoArchivo: '/run/secrets/identidad/secreto',
    });
  });

  it.each(['no es url', 'file:///etc/passwd', 'ftp://ms-identidad'])('rechaza IDENTIDAD_URL = %s', (valor) => {
    vi.stubEnv('IDENTIDAD_URL', valor);

    expect(() => cargarConfiguracion()).toThrow('IDENTIDAD_URL');
  });

  it('lee la URL de db_academico de DATABASE_URL y la deja vacía si no existe', () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://usr_academico:x@postgres:5432/db_academico');
    expect(cargarConfiguracion().baseDatosUrl).toBe('postgresql://usr_academico:x@postgres:5432/db_academico');

    vi.stubEnv('DATABASE_URL', '');
    expect(cargarConfiguracion().baseDatosUrl).toBeUndefined();
  });

  it('valida los tokens con el JWKS, el emisor y la audiencia de ms-identidad por defecto', () => {
    vi.stubEnv('IDENTIDAD_URL', '');
    vi.stubEnv('AULACONECTA_JWKS_URL', '');
    vi.stubEnv('AULACONECTA_JWT_EMISOR', '');
    vi.stubEnv('AULACONECTA_JWT_AUDIENCIA', '');

    expect(cargarConfiguracion().jwt).toEqual({
      jwksUrl: 'https://ms-identidad:8443/.well-known/jwks.json',
      emisor: 'aulaconecta-identidad',
      audiencia: 'aulaconecta',
    });
  });

  it.each(['no es url', 'file:///etc/passwd'])('rechaza AULACONECTA_JWKS_URL = %s', (valor) => {
    vi.stubEnv('AULACONECTA_JWKS_URL', valor);

    expect(() => cargarConfiguracion()).toThrow('AULACONECTA_JWKS_URL');
  });

  describe('publicador de la outbox (T1223-M)', () => {
    it('queda sin URL y con 2 s y lote de 50 por defecto', () => {
      delete process.env.RABBITMQ_URL;
      delete process.env.OUTBOX_INTERVALO_MS;
      delete process.env.OUTBOX_LOTE;

      expect(cargarConfiguracion().rabbitmq).toEqual({ url: undefined, intervaloMs: 2000, lote: 50 });
    });

    it('lee la URL, el intervalo y el lote', () => {
      vi.stubEnv('RABBITMQ_URL', 'amqp://usuario:clave@rabbitmq:5672/%2F');
      vi.stubEnv('OUTBOX_INTERVALO_MS', '500');
      vi.stubEnv('OUTBOX_LOTE', '10');

      expect(cargarConfiguracion().rabbitmq).toEqual({ url: 'amqp://usuario:clave@rabbitmq:5672/%2F', intervaloMs: 500, lote: 10 });
    });

    it('rechaza una URL inválida sin repetirla en el mensaje (lleva la contraseña)', () => {
      vi.stubEnv('RABBITMQ_URL', 'http://usuario:clave-secreta@rabbitmq');

      expect(() => cargarConfiguracion()).toThrow('RABBITMQ_URL debe usar amqp o amqps.');
      vi.stubEnv('RABBITMQ_URL', 'no es una url con clave-secreta');
      expect(() => cargarConfiguracion()).toThrow(/^RABBITMQ_URL no es una URL válida\.$/);
    });

    it.each(['0', '-1', 'abc', '1.5', '501'])('rechaza OUTBOX_LOTE=%s', (valor) => {
      vi.stubEnv('OUTBOX_LOTE', valor);

      expect(() => cargarConfiguracion()).toThrow('OUTBOX_LOTE');
    });
  });
});
