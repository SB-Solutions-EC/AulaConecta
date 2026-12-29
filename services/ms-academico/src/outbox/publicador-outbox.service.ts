import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../base-datos/prisma.service';
import { ConfiguracionRabbitmq } from '../config/configuracion';
import { eventosOutbox, eventosOutboxPendientes } from '../metricas/metricas';
import { acotar, ConectarAmqp, conectarAmqp, ConexionAmqp, PropiedadesMensaje } from './amqp';
import { CerraduraLider, CrearCerradura, crearCerraduraPg } from './cerradura-lider';
import { EXCHANGE_EVENTOS, TIPOS_DE_EVENTO } from './eventos';

// Publicador de la outbox (T1223-M, RF-30, RF-31, RF-35). Lee los eventos pendientes que los servicios escribieron
// en la misma transacción que el cambio y los publica en RabbitMQ.
//
// Garantía: AL MENOS UNA VEZ. Cada evento se publica con confirmación del broker y solo después de su ack se marca
// publicado. Si la instancia cae entre el ack y la marca, o falla la marca, el evento se reenvía. Es seguro:
// ms-notificaciones es idempotente por messageId (= id de la fila). Ninguna llamada de red va dentro de una
// transacción de base de datos: la lectura, la publicación y la marca son pasos separados.
//
// Orden: por creadoEn y de uno en uno. Si el broker rechaza uno, la pasada se corta y se reintenta con backoff
// (así no se saltan eventos); solo las filas imposibles de publicar se omiten para no bloquear a las demás.

export const PUERTOS_OUTBOX = Symbol('PUERTOS_OUTBOX');

export interface PuertosOutbox {
  conectar: ConectarAmqp;
  crearCerradura: CrearCerradura;
}

const puertosReales: PuertosOutbox = { conectar: conectarAmqp, crearCerradura: crearCerraduraPg };

export const ESPERA_MINIMA_MS = 1000;
/** Fallos seguidos tras los cuales el líder suelta el bloqueo para que otra instancia (con mejor conexión) lo tome. */
export const FALLOS_PARA_CEDER = 3;
/** Cuánto espera el apagado a que termine la pasada en curso. */
export const ESPERA_APAGADO_MS = 5000;
export const ESPERA_MAXIMA_MS = 30_000;
const CONTENT_TYPE = 'application/json';
const PERSISTENTE = 2;
/** Tope del consumidor es 64 KB; se deja margen. */
const TAMANO_MAXIMO_BYTES = 60 * 1024;

/** Backoff exponencial acotado: 1 s, 2 s, 4 s... hasta 30 s. */
export function esperaTrasFallo(fallos: number): number {
  return Math.min(ESPERA_MINIMA_MS * 2 ** Math.max(fallos - 1, 0), ESPERA_MAXIMA_MS);
}

interface FilaOutbox {
  id: string;
  tipo: string;
  payload: unknown;
  creadoEn: Date;
}

interface Mensaje {
  clave: string;
  contenido: Buffer;
  propiedades: PropiedadesMensaje;
}

/** Null si la fila no se puede publicar nunca (tipo desconocido, cuerpo que no es un objeto o demasiado grande). */
export function aMensaje(fila: FilaOutbox): Mensaje | null {
  const esObjeto = typeof fila.payload === 'object' && fila.payload !== null && !Array.isArray(fila.payload);
  if (!TIPOS_DE_EVENTO.includes(fila.tipo) || !esObjeto) {
    return null;
  }
  const contenido = Buffer.from(JSON.stringify(fila.payload));
  if (contenido.length > TAMANO_MAXIMO_BYTES) {
    return null;
  }
  const propiedades = { messageId: fila.id, contentType: CONTENT_TYPE, deliveryMode: PERSISTENTE, timestamp: Math.floor(fila.creadoEn.getTime() / 1000) };
  return { clave: fila.tipo, contenido, propiedades };
}

/** Solo el nombre y el código del error: el texto puede llevar la URL (con la contraseña) o datos personales. */
function describir(error: unknown): string {
  const { name = 'Error', code } = (error ?? {}) as { name?: string; code?: string };
  return code ? `${name} (${code})` : name;
}

@Injectable()
export class PublicadorOutbox implements OnModuleInit, OnModuleDestroy {
  private readonly registro = new Logger('PublicadorOutbox');
  private readonly configuracion: ConfiguracionRabbitmq;
  private readonly baseDatosUrl?: string;
  private cerradura?: CerraduraLider;
  private conexion?: ConexionAmqp;
  private fallos = 0;
  private detenido = false;
  private ciclo?: Promise<void>;
  private despertar?: () => void;
  /** Filas imposibles de publicar: se omiten (en memoria) para que no bloqueen el lote. Se vuelven a ver al reiniciar. */
  private readonly omitidas = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
    @Optional() @Inject(PUERTOS_OUTBOX) private readonly puertos: PuertosOutbox = puertosReales,
  ) {
    this.configuracion = config.getOrThrow<ConfiguracionRabbitmq>('rabbitmq');
    this.baseDatosUrl = config.get<string>('baseDatosUrl');
  }

  /** No espera a RabbitMQ: el arranque y /health no dependen del broker. */
  onModuleInit(): void {
    if (!this.configuracion.url || !this.baseDatosUrl) {
      this.registro.log('RABBITMQ_URL o DATABASE_URL no están definidas: el publicador de la outbox queda desactivado.');
      return;
    }
    this.ciclo = this.correr();
  }

  async onModuleDestroy(): Promise<void> {
    this.detenido = true;
    this.despertar?.();
    // Acotado: una pasada atascada no debe dejar el proceso colgado con el bloqueo tomado
    await acotar(this.ciclo ?? Promise.resolve(), ESPERA_APAGADO_MS, 'Apagado del publicador').catch(() => undefined);
    await this.cerrarConexion();
    await this.cerradura?.liberar();
  }

  private async correr(): Promise<void> {
    while (!this.detenido) {
      const espera = await this.ejecutarPasada();
      await this.dormir(espera);
    }
  }

  private dormir(milisegundos: number): Promise<void> {
    if (milisegundos <= 0 || this.detenido) {
      return Promise.resolve();
    }
    return new Promise((resolver) => {
      const temporizador = setTimeout(resolver, milisegundos);
      this.despertar = () => {
        clearTimeout(temporizador);
        resolver();
      };
    });
  }

  /** Una pasada completa. Devuelve cuántos milisegundos esperar antes de la siguiente (0 si queda más por publicar). */
  async ejecutarPasada(): Promise<number> {
    try {
      if (!(await this.laCerradura().adquirir())) {
        return this.configuracion.intervaloMs;
      }
      const conexion = await this.conexionLista();
      const publicadas = await this.publicarLote(conexion);
      this.fallos = 0;
      await this.actualizarPendientes();
      return publicadas >= this.configuracion.lote ? 0 : this.configuracion.intervaloMs;
    } catch (error) {
      this.fallos += 1;
      eventosOutbox.inc({ resultado: 'error' });
      const espera = esperaTrasFallo(this.fallos);
      this.registro.warn(`No se pudo publicar la outbox (${describir(error)}); se reintenta en ${espera / 1000} s.`);
      await this.cerrarConexion();
      await this.cederLiderazgoSiNoPuede();
      await this.actualizarPendientes();
      return espera;
    }
  }

  /** Un líder que no logra publicar no debe retener el bloqueo para siempre. */
  private async cederLiderazgoSiNoPuede(): Promise<void> {
    if (this.fallos >= FALLOS_PARA_CEDER) {
      await this.cerradura?.liberar().catch(() => undefined);
    }
  }

  private laCerradura(): CerraduraLider {
    this.cerradura ??= this.puertos.crearCerradura(this.baseDatosUrl as string);
    return this.cerradura;
  }

  private async conexionLista(): Promise<ConexionAmqp> {
    if (this.conexion) {
      return this.conexion;
    }
    const conexion = await this.puertos.conectar(this.configuracion.url as string);
    conexion.alPerderse(() => {
      if (this.conexion === conexion) {
        this.conexion = undefined;
      }
    });
    this.conexion = conexion;
    this.registro.log('Publicador de la outbox conectado a RabbitMQ.');
    return conexion;
  }

  private async cerrarConexion(): Promise<void> {
    const conexion = this.conexion;
    this.conexion = undefined;
    await conexion?.cerrar();
  }

  private async publicarLote(conexion: ConexionAmqp): Promise<number> {
    const filas = await this.prisma.outbox.findMany({
      where: { publicadoEn: null, ...(this.omitidas.size > 0 ? { id: { notIn: [...this.omitidas] } } : {}) },
      orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
      take: this.configuracion.lote,
      select: { id: true, tipo: true, payload: true, creadoEn: true },
    });
    for (const fila of filas) {
      // Si el bloqueo cayó a mitad del lote, otra instancia puede estar publicando: se corta
      if (this.detenido || !this.laCerradura().esLider()) {
        break;
      }
      await this.publicarFila(conexion, fila);
    }
    return filas.length;
  }

  private async publicarFila(conexion: ConexionAmqp, fila: FilaOutbox): Promise<void> {
    const mensaje = aMensaje(fila);
    if (mensaje === null) {
      // Nunca se registra el cuerpo: trae nombres de menores
      this.omitidas.add(fila.id);
      eventosOutbox.inc({ resultado: 'descartado' });
      this.registro.error(`Evento ${fila.id} (${fila.tipo}) no se puede publicar: se omite.`);
      return;
    }
    await conexion.canal.publicar(EXCHANGE_EVENTOS, mensaje.clave, mensaje.contenido, mensaje.propiedades);
    // Solo tras el ack. Condicional: si otra instancia ya lo marcó (relevo de líder) no se pisa
    await this.prisma.outbox.updateMany({ where: { id: fila.id, publicadoEn: null }, data: { publicadoEn: new Date() } });
    eventosOutbox.inc({ resultado: 'publicado' });
  }

  /** La métrica nunca debe alterar el resultado de la pasada: su error se registra y se ignora. */
  private async actualizarPendientes(): Promise<void> {
    try {
      eventosOutboxPendientes.set(await this.prisma.outbox.count({ where: { publicadoEn: null } }));
    } catch (error) {
      this.registro.warn(`No se pudo contar los eventos pendientes (${describir(error)}).`);
    }
  }
}
