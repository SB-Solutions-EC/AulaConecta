import { Client, ClientConfig } from 'pg';

// Una sola instancia de ms-academico publica la outbox a la vez (T1223-M). Se elige con un bloqueo asesor de
// sesión de PostgreSQL (pg_try_advisory_lock) sobre una conexión propia y dedicada. Por qué así y no con
// FOR UPDATE SKIP LOCKED: ese bloqueo vive lo que dura una transacción y obligaría a tenerla abierta durante
// la llamada de red a RabbitMQ, que las reglas del proyecto prohíben. El bloqueo de sesión se libera solo si la
// instancia o su conexión mueren, así que otra toma el relevo en el siguiente ciclo.

const NOMBRE_DEL_BLOQUEO = 'aulaconecta.outbox.publicador';
const TIEMPO_CONEXION_MS = 5000;
export const TIEMPO_CONSULTA_MS = 5000;
const TIEMPO_CIERRE_MS = 3000;

/** Opciones del cliente dedicado: una consulta o una conexión colgadas no deben detener el ciclo. */
export function opcionesCliente(urlBaseDatos: string): ClientConfig {
  return {
    connectionString: urlBaseDatos,
    connectionTimeoutMillis: TIEMPO_CONEXION_MS,
    keepAlive: true,
    query_timeout: TIEMPO_CONSULTA_MS,
    statement_timeout: TIEMPO_CONSULTA_MS,
  };
}

export interface CerraduraLider {
  /** True si esta instancia es (o acaba de convertirse en) la que publica. Lanza si la base no responde. */
  adquirir(): Promise<boolean>;
  /** Estado en memoria (sin ir a la base): false en cuanto se sabe que el bloqueo ya no es nuestro. */
  esLider(): boolean;
  liberar(): Promise<void>;
}

export type CrearCerradura = (urlBaseDatos: string) => CerraduraLider;

export class CerraduraLiderPg implements CerraduraLider {
  private cliente?: Client;
  private lider = false;

  constructor(private readonly urlBaseDatos: string) {}

  async adquirir(): Promise<boolean> {
    try {
      const cliente = await this.conectado();
      if (this.lider) {
        // Si la conexión murió el bloqueo ya no existe: la consulta lo revela
        await cliente.query('SELECT 1');
        return true;
      }
      const { rows } = await cliente.query<{ ok: boolean }>('SELECT pg_try_advisory_lock(hashtext($1)) AS ok', [NOMBRE_DEL_BLOQUEO]);
      this.lider = rows[0]?.ok === true;
      return this.lider;
    } catch (error) {
      await this.liberar();
      throw error;
    }
  }

  esLider(): boolean {
    return this.lider;
  }

  async liberar(): Promise<void> {
    const cliente = this.cliente;
    this.cliente = undefined;
    this.lider = false;
    // Cerrar la conexión libera el bloqueo
    // end() espera al servidor: se acota para no colgar el cierre si el socket murió
    await Promise.race([cliente?.end().catch(() => undefined), new Promise((listo) => setTimeout(listo, TIEMPO_CIERRE_MS).unref())]);
  }

  private async conectado(): Promise<Client> {
    if (this.cliente) {
      return this.cliente;
    }
    const cliente = new Client(opcionesCliente(this.urlBaseDatos));
    cliente.on('error', () => {
      if (this.cliente === cliente) {
        this.cliente = undefined;
        this.lider = false;
      }
    });
    await cliente.connect();
    this.cliente = cliente;
    return cliente;
  }
}

export const crearCerraduraPg: CrearCerradura = (url) => new CerraduraLiderPg(url);
