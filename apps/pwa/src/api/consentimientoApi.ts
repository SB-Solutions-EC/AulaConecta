import { clienteHttp, type ClienteHttp } from './clienteHttp';

export type EstadoConsentimiento = 'AUTORIZADO' | 'BAJA' | 'SIN_AUTORIZAR';

export interface ContactoConsentimiento {
  id: string;
  representanteId: string;
  /** Cuenta del representante; null en contactos anteriores a este campo. */
  representanteUsuarioId: string | null;
  estudianteId: string;
  nombreRepresentante?: string;
  nombreEstudiante?: string;
  whatsapp: string;
  autorizaAvisos: boolean;
  fechaAutorizacion?: string | null;
  fechaBaja?: string | null;
  version: number;
}

export interface SolicitudCrearContactoConsentimiento {
  id?: string;
  representanteId: string;
  /** Cuenta del representante en ms-identidad (usuarioId de su persona). */
  representanteUsuarioId: string;
  estudianteId: string;
  whatsapp: string;
  autorizaAvisos: boolean;
}

export interface SolicitudActualizarConsentimiento {
  autorizaAvisos: boolean;
  version: number;
}

export interface FiltroContactosConsentimiento {
  representanteId?: string;
  estudianteId?: string;
}

const REGEX_E164 = /^\+[1-9]\d{7,14}$/;
const RUTA_CONTACTOS = '/api/notificaciones/contactos';

/**
 * Elimina espacios, guiones y paréntesis de un número telefónico.
 */
export function normalizarTelefonoE164(valor: string): string {
  return valor.replaceAll(/[\s\-()]/g, '');
}

/**
 * Valida que el número cumpla formato internacional E.164 (ej. +593 9XXXXXXXX).
 */
export function esTelefonoE164Valido(valor: string): boolean {
  return REGEX_E164.test(normalizarTelefonoE164(valor));
}

/**
 * Oculta los dígitos centrales de un número para proteger la privacidad en pantalla.
 */
export function enmascararTelefono(valor: string): string {
  const limpio = normalizarTelefonoE164(valor);
  if (limpio.length <= 6) {
    return limpio;
  }
  const prefijo = limpio.slice(0, 4);
  const sufijo = limpio.slice(-3);
  const ocultos = '•'.repeat(Math.max(4, limpio.length - 7));
  return `${prefijo}${ocultos}${sufijo}`;
}

/**
 * Evalúa el estado efectivo de consentimiento replicando la regla del servidor:
 * solo está autorizado si autorizaAvisos es verdadero, tiene fecha de autorización
 * y no existe una baja posterior o igual a dicha autorización.
 */
export function evaluarEstadoConsentimiento(
  contacto: Pick<
    ContactoConsentimiento,
    'autorizaAvisos' | 'fechaAutorizacion' | 'fechaBaja'
  >,
): EstadoConsentimiento {
  if (!contacto.autorizaAvisos) {
    return contacto.fechaBaja ? 'BAJA' : 'SIN_AUTORIZAR';
  }
  if (!contacto.fechaAutorizacion) {
    return 'SIN_AUTORIZAR';
  }
  if (contacto.fechaBaja) {
    const msAutorizacion = Date.parse(contacto.fechaAutorizacion);
    const msBaja = Date.parse(contacto.fechaBaja);
    if (
      !Number.isNaN(msAutorizacion) &&
      !Number.isNaN(msBaja) &&
      msBaja >= msAutorizacion
    ) {
      return 'BAJA';
    }
  }
  return 'AUTORIZADO';
}

/**
 * Cliente HTTP de contactos y consentimiento de avisos de ms-notificaciones.
 */
export class ServicioConsentimientoApi {
  private readonly cliente: ClienteHttp;

  constructor(cliente: ClienteHttp = clienteHttp) {
    this.cliente = cliente;
  }

  public listarContactos(
    filtro?: FiltroContactosConsentimiento,
  ): Promise<ContactoConsentimiento[]> {
    const params = new URLSearchParams();
    if (filtro?.representanteId?.trim()) {
      params.set('representanteId', filtro.representanteId.trim());
    }
    if (filtro?.estudianteId?.trim()) {
      params.set('estudianteId', filtro.estudianteId.trim());
    }
    const query = params.toString();
    return this.cliente.get<ContactoConsentimiento[]>(
      query ? `${RUTA_CONTACTOS}?${query}` : RUTA_CONTACTOS,
    );
  }

  public crearContacto(
    solicitud: SolicitudCrearContactoConsentimiento,
  ): Promise<ContactoConsentimiento> {
    return this.cliente.post<ContactoConsentimiento>(RUTA_CONTACTOS, solicitud);
  }

  public actualizarConsentimiento(
    contactoId: string,
    solicitud: SolicitudActualizarConsentimiento,
  ): Promise<ContactoConsentimiento> {
    return this.cliente.patch<ContactoConsentimiento>(
      `${RUTA_CONTACTOS}/${encodeURIComponent(contactoId)}/consentimiento`,
      solicitud,
    );
  }
}

export const servicioConsentimientoApi = new ServicioConsentimientoApi();
