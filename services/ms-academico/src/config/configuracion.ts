// Toda la configuración llega por variables de entorno (nada de secretos en el código).
export interface ConfiguracionIdentidad {
  /** URL interna de ms-identidad (por la red interna, sin pasar por el gateway). */
  url: string;
  clienteId: string;
  /** Archivo con el secreto de servicio (un volumen de solo lectura); el secreto nunca va en una variable. */
  secretoArchivo?: string;
  /** Tiempo máximo de cada llamada a ms-identidad. */
  tiempoMaximoMs: number;
}

/** Validación de los tokens de acceso que emite ms-identidad. */
export interface ConfiguracionJwt {
  /** JWKS público de ms-identidad (por la red interna). */
  jwksUrl: string;
  emisor: string;
  audiencia: string;
}

/** Caché Redis del tablero (T1202-A). Sin URL, el tablero se calcula siempre. */
export interface ConfiguracionRedis {
  url?: string;
  ttlTableroSegundos: number;
}

/** Publicador de la outbox hacia RabbitMQ (T1223-M). Sin URL queda desactivado. */
export interface ConfiguracionRabbitmq {
  /** RABBITMQ_URL: lleva la contraseña, nunca se registra en los logs. */
  url?: string;
  intervaloMs: number;
  lote: number;
}

export interface Configuracion {
  entorno: string;
  puerto: number;
  /** Puerto interno de las métricas de Prometheus (T1202-A); -1 lo apaga. El gateway no lo publica. */
  metricasPuerto: number;
  redis: ConfiguracionRedis;
  rabbitmq: ConfiguracionRabbitmq;
  swaggerHabilitado: boolean;
  /** URL de db_academico (DATABASE_URL); sin ella el servicio arranca, pero no puede guardar datos. */
  baseDatosUrl?: string;
  identidad: ConfiguracionIdentidad;
  jwt: ConfiguracionJwt;
  /** Conversor interno de Word a PDF (T1216-A). */
  gotenbergUrl: string;
}

function urlHttp(variable: string, valor: string): string {
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    throw new Error(`${variable} no es una URL válida: ${valor}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${variable} debe usar http o https: ${valor}`);
  }
  return url.toString().replace(/\/$/, '');
}

const LOTE_MAXIMO_OUTBOX = 500;

function enteroPositivo(variable: string, valor: string | undefined, porDefecto: number, maximo = Number.MAX_SAFE_INTEGER): number {
  const numero = valor === undefined || valor === '' ? porDefecto : Number(valor);
  if (!Number.isInteger(numero) || numero < 1 || numero > maximo) {
    throw new Error(`${variable} debe ser un entero entre 1 y ${maximo}.`);
  }
  return numero;
}

function urlAmqp(valor: string | undefined): string | undefined {
  if (!valor) {
    return undefined;
  }
  let protocolo: string;
  try {
    protocolo = new URL(valor).protocol;
  } catch {
    // El valor lleva la contraseña: no va en el mensaje
    throw new Error('RABBITMQ_URL no es una URL válida.');
  }
  if (protocolo !== 'amqp:' && protocolo !== 'amqps:') {
    throw new Error('RABBITMQ_URL debe usar amqp o amqps.');
  }
  return valor;
}

export function cargarConfiguracion(): Configuracion {
  const entorno = process.env.NODE_ENV ?? 'development';
  const puerto = Number.parseInt(process.env.PORT ?? '3000', 10);

  if (Number.isNaN(puerto) || puerto < 1 || puerto > 65535) {
    throw new Error(`PORT no es un puerto válido: ${process.env.PORT}`);
  }

  const urlIdentidad = urlHttp('IDENTIDAD_URL', process.env.IDENTIDAD_URL || 'https://ms-identidad:8443');

  const metricasPuerto = Number.parseInt(process.env.METRICAS_PUERTO ?? '9464', 10);
  if (Number.isNaN(metricasPuerto) || metricasPuerto < -1 || metricasPuerto > 65535) {
    throw new Error(`METRICAS_PUERTO no es un puerto válido: ${process.env.METRICAS_PUERTO}`);
  }
  const ttlTablero = Number.parseInt(process.env.REDIS_TTL_TABLERO ?? '60', 10);
  if (Number.isNaN(ttlTablero) || ttlTablero < 1) {
    throw new Error(`REDIS_TTL_TABLERO debe ser un número de segundos mayor que 0: ${process.env.REDIS_TTL_TABLERO}`);
  }

  return {
    entorno,
    puerto,
    metricasPuerto,
    redis: { url: process.env.REDIS_URL || undefined, ttlTableroSegundos: ttlTablero },
    rabbitmq: {
      url: urlAmqp(process.env.RABBITMQ_URL),
      intervaloMs: enteroPositivo('OUTBOX_INTERVALO_MS', process.env.OUTBOX_INTERVALO_MS, 2000),
      lote: enteroPositivo('OUTBOX_LOTE', process.env.OUTBOX_LOTE, 50, LOTE_MAXIMO_OUTBOX),
    },
    // En producción Swagger se apaga salvo que se pida explícitamente.
    swaggerHabilitado: (process.env.SWAGGER_HABILITADO ?? (entorno === 'production' ? 'false' : 'true')) === 'true',
    baseDatosUrl: process.env.DATABASE_URL || undefined,
    gotenbergUrl: urlHttp('GOTENBERG_URL', process.env.GOTENBERG_URL || 'http://gotenberg:3000'),
    identidad: {
      url: urlIdentidad,
      clienteId: process.env.AULACONECTA_CLIENTE_ID || 'ms-academico',
      secretoArchivo: process.env.AULACONECTA_CLIENTE_SECRETO_ARCHIVO || undefined,
      tiempoMaximoMs: 5000,
    },
    jwt: {
      // Por defecto, el JWKS que publica la misma ms-identidad
      jwksUrl: urlHttp('AULACONECTA_JWKS_URL', process.env.AULACONECTA_JWKS_URL || `${urlIdentidad}/.well-known/jwks.json`),
      emisor: process.env.AULACONECTA_JWT_EMISOR || 'aulaconecta-identidad',
      audiencia: process.env.AULACONECTA_JWT_AUDIENCIA || 'aulaconecta',
    },
  };
}
