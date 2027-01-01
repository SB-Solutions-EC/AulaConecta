import { clienteHttp, type ClienteHttp } from './clienteHttp';
import type { MotivoNotificacion } from './historialNotificacionesApi';

export interface AvisoPendiente {
  id: string;
  version: number;
  motivo: MotivoNotificacion;
  estudiante: string;
  representante: string;
  materia: string;
  tarea?: string | null;
  fecha?: string | null;
  numero: string;
  mensaje: string;
  creadaEn: string;
}

export type PuestoNumero = 'SECRETARIA' | 'VICERRECTORADO';

export interface NumerosInstitucionales {
  secretaria: string | null;
  vicerrectorado: string | null;
}

const BASE = '/api/notificaciones';

/** Enlace de WhatsApp con el mensaje ya escrito, o null si el número no sirve. */
export function enlaceWhatsApp(numero: string, mensaje: string): string | null {
  const digitos = numero.replace(/^\+/, '');
  if (!/^[1-9]\d{6,14}$/.test(digitos) || !mensaje.trim()) {
    return null;
  }
  return `https://wa.me/${digitos}?text=${encodeURIComponent(mensaje)}`;
}

/** Fila de auditoría: quién envió o quitó un aviso. */
export interface RegistroEnvio {
  id: string;
  estado: 'ENVIADA_MANUAL' | 'DESCARTADA';
  motivo: string;
  estudiante: string;
  representante: string;
  materia: string;
  tarea?: string | null;
  numero: string;
  mensaje?: string | null;
  puesto?: PuestoNumero | null;
  numeroOrigen?: string | null;
  atendidaEn: string;
}

export class ServicioEnviosApi {
  private readonly cliente: ClienteHttp;

  constructor(cliente: ClienteHttp = clienteHttp) {
    this.cliente = cliente;
  }

  public listarPendientes(): Promise<AvisoPendiente[]> {
    return this.cliente.get<AvisoPendiente[]>(`${BASE}/notificaciones/pendientes`);
  }

  public atender(
    id: string,
    accion: 'marcar-enviada-manual' | 'descartar',
    version: number,
    mensaje?: string,
  ): Promise<unknown> {
    return this.cliente.post(
      `${BASE}/notificaciones/${encodeURIComponent(id)}/${accion}`,
      { version, mensaje },
    );
  }

  public verRegistro(): Promise<RegistroEnvio[]> {
    return this.cliente.get<RegistroEnvio[]>(`${BASE}/notificaciones/registro`);
  }

  public verNumeros(): Promise<NumerosInstitucionales> {
    return this.cliente.get<NumerosInstitucionales>(`${BASE}/numero-institucional`);
  }

  /** `numero` nulo quita el de vicerrectorado; el de secretaría solo se puede cambiar. */
  public cambiarNumero(
    puesto: PuestoNumero,
    numero: string | null,
    numeroAnterior: string | null,
  ): Promise<NumerosInstitucionales> {
    return this.cliente.put<NumerosInstitucionales>(`${BASE}/numero-institucional`, {
      puesto,
      numero,
      numeroAnterior,
    });
  }
}

export const servicioEnviosApi = new ServicioEnviosApi();
