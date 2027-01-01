import { clienteHttp, type ClienteHttp } from './clienteHttp';

export type CanalNotificacion = 'PUSH' | 'WHATSAPP_ASISTIDO' | 'WHATSAPP_API';

export type MotivoNotificacion =
  | 'CONFIRMACION_AUTORIZACION'
  | 'PROMEDIO_BAJO'
  | 'FALTA_SIN_JUSTIFICAR'
  | 'TAREA_BAJA';

export type EstadoNotificacion =
  | 'EN_COLA'
  | 'ENVIANDO'
  | 'ENVIADA'
  | 'ENTREGADA'
  | 'FALLIDA'
  | 'PREPARADA'
  | 'ENVIADA_MANUAL'
  | 'POR_REVISAR'
  | 'SIN_AUTORIZACION';

export interface NotificacionHistorial {
  id: string;
  contactoId: string;
  plantillaId: string;
  eventoId?: string | null;
  canal: CanalNotificacion;
  motivo: MotivoNotificacion;
  claveAntiduplicado: string;
  estado: EstadoNotificacion;
  enlaceWaMe?: string | null;
  enviadaPorUsuarioId?: string | null;
  intentos: number;
  motivoFallo?: string | null;
  idMensajeProveedor?: string | null;
  creadaEn: string;
  enviadaEn?: string | null;
  version: number;
  nombreEstudiante?: string;
  nombreRepresentante?: string;
}

export interface FiltroHistorialNotificaciones {
  estudianteId?: string;
  contactoId?: string;
  canal?: CanalNotificacion;
  motivo?: MotivoNotificacion;
  estado?: EstadoNotificacion;
}

export interface ResumenHistorialNotificaciones {
  total: number;
  entregadasOEnviadas: number;
  preparadas: number;
  conIncidencia: number;
}

const RUTA_NOTIFICACIONES = '/api/notificaciones/notificaciones';
const REGEX_WAME = /^https:\/\/wa\.me\/[1-9]\d{6,14}(?:\?.*)?$/;

/**
 * Permite únicamente enlaces https://wa.me/<dígitos> para evitar esquemas peligrosos o dominios externos.
 */
export function esEnlaceWaMeSeguro(url?: string | null): boolean {
  if (typeof url !== 'string') {
    return false;
  }
  const limpio = url.trim();
  if (!limpio) {
    return false;
  }
  return REGEX_WAME.test(limpio);
}

/**
 * Calcula los contadores principales del historial de notificaciones.
 */
export function resumirHistorialNotificaciones(
  lista: ReadonlyArray<NotificacionHistorial>,
): ResumenHistorialNotificaciones {
  let entregadasOEnviadas = 0;
  let preparadas = 0;
  let conIncidencia = 0;

  for (const item of lista) {
    if (
      item.estado === 'ENVIADA' ||
      item.estado === 'ENTREGADA' ||
      item.estado === 'ENVIADA_MANUAL'
    ) {
      entregadasOEnviadas += 1;
    } else if (item.estado === 'PREPARADA') {
      preparadas += 1;
    } else if (
      item.estado === 'FALLIDA' ||
      item.estado === 'POR_REVISAR' ||
      item.estado === 'SIN_AUTORIZACION'
    ) {
      conIncidencia += 1;
    }
  }

  return {
    total: lista.length,
    entregadasOEnviadas,
    preparadas,
    conIncidencia,
  };
}

/**
 * Cliente HTTP del historial de avisos y confirmación de WhatsApp asistido de ms-notificaciones.
 */
export class ServicioHistorialNotificacionesApi {
  private readonly cliente: ClienteHttp;

  constructor(cliente: ClienteHttp = clienteHttp) {
    this.cliente = cliente;
  }

  public listarNotificaciones(
    filtro?: FiltroHistorialNotificaciones,
  ): Promise<NotificacionHistorial[]> {
    const params = new URLSearchParams();
    if (filtro?.estudianteId?.trim()) {
      params.set('estudianteId', filtro.estudianteId.trim());
    }
    if (filtro?.contactoId?.trim()) {
      params.set('contactoId', filtro.contactoId.trim());
    }
    if (filtro?.canal) {
      params.set('canal', filtro.canal);
    }
    if (filtro?.motivo) {
      params.set('motivo', filtro.motivo);
    }
    if (filtro?.estado) {
      params.set('estado', filtro.estado);
    }
    const query = params.toString();
    return this.cliente.get<NotificacionHistorial[]>(
      query ? `${RUTA_NOTIFICACIONES}?${query}` : RUTA_NOTIFICACIONES,
    );
  }

  public marcarEnviadaManual(
    id: string,
    version: number,
  ): Promise<NotificacionHistorial> {
    return this.cliente.post<NotificacionHistorial>(
      `${RUTA_NOTIFICACIONES}/${encodeURIComponent(id)}/marcar-enviada-manual`,
      { version },
    );
  }
}

export const servicioHistorialNotificacionesApi =
  new ServicioHistorialNotificacionesApi();
