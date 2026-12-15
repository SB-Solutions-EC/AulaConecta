import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { consultasCacheTablero } from '../metricas/metricas';

const PREFIJO = 'tablero:';

/**
 * Caché Redis del tablero del Administrador (RF-25, T1202-A). El tablero agrega las notas de todos los cursos y es
 * caro de calcular; se guarda unos segundos (REDIS_TTL_TABLERO) y se invalida cuando cambian las notas.
 *
 * Si no hay REDIS_URL, o Redis no responde, el tablero se calcula igual: la caché nunca deja el tablero sin datos.
 * Uso desde el servicio del tablero (T1202-M):
 *   return this.cache.obtener(`institucional:${anioLectivoId ?? 'todos'}`, () => this.calcularTablero(anioLectivoId));
 * y, al guardar una nota, `await this.cache.invalidar()`.
 */
@Injectable()
export class CacheTablero implements OnModuleDestroy {
  private readonly cliente?: Redis;
  private readonly ttlSegundos: number;

  constructor(config: ConfigService) {
    const url = config.get<string>('redis.url');
    this.ttlSegundos = config.get<number>('redis.ttlTableroSegundos') ?? 60;
    if (url) {
      this.cliente = new Redis(url, {
        // Si Redis no contesta en medio segundo se calcula el tablero: mejor eso que hacer esperar al usuario.
        // (Sin cola de comandos, las primeras consultas fallarían mientras el cliente todavía se conecta.)
        commandTimeout: 500,
        maxRetriesPerRequest: 1,
        connectTimeout: 2000,
      });
      this.cliente.on('error', (error: Error) => Logger.warn(`Redis no responde: ${error.message}`, 'CacheTablero'));
    }
  }

  /** Devuelve el valor guardado o lo calcula, lo guarda con su TTL y lo devuelve. */
  async obtener<T>(clave: string, calcular: () => Promise<T>): Promise<T> {
    if (!this.cliente) {
      return calcular();
    }
    const llave = `${PREFIJO}${clave}`;
    try {
      const guardado = await this.cliente.get(llave);
      if (guardado !== null) {
        consultasCacheTablero.inc({ resultado: 'acierto' });
        return JSON.parse(guardado) as T;
      }
      consultasCacheTablero.inc({ resultado: 'fallo' });
    } catch {
      consultasCacheTablero.inc({ resultado: 'error' });
      return calcular();
    }
    const valor = await calcular();
    try {
      await this.cliente.set(llave, JSON.stringify(valor), 'EX', this.ttlSegundos);
    } catch {
      consultasCacheTablero.inc({ resultado: 'error' });
    }
    return valor;
  }

  /** Borra todos los tableros guardados (por ejemplo, al cambiar una nota). Si Redis no responde, vencen con su TTL. */
  async invalidar(): Promise<void> {
    if (!this.cliente) {
      return;
    }
    try {
      let cursor = '0';
      do {
        const [siguiente, llaves] = await this.cliente.scan(cursor, 'MATCH', `${PREFIJO}*`, 'COUNT', 100);
        if (llaves.length > 0) {
          await this.cliente.unlink(...llaves);
        }
        cursor = siguiente;
      } while (cursor !== '0');
      consultasCacheTablero.inc({ resultado: 'invalidacion' });
    } catch {
      consultasCacheTablero.inc({ resultado: 'error' });
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.cliente?.quit().catch(() => this.cliente?.disconnect());
  }
}
