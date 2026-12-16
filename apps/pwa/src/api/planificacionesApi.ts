import { clienteHttp, type ClienteHttp } from './clienteHttp';

export type EstadoPlanificacion =
  | 'BORRADOR'
  | 'EN_REVISION'
  | 'APROBADA'
  | 'CON_OBSERVACIONES';

export interface DatosInformativosPlanificacion {
  cursoNombre?: string;
  materiaNombre?: string;
  docenteNombre?: string;
  trimestre?: 1 | 2 | 3;
  fechaInicio?: string;
  fechaFin?: string;
  objetivoAprendizaje: string;
  ejesTransversales: string;
  estandarAprendizaje: string;
  adaptacionesDua: string;
  [clave: string]: unknown;
}

export interface ContenidoSemanaErca {
  destrezas: string;
  experiencia: string;
  reflexion: string;
  conceptualizacion: string;
  aplicacion: string;
  recursos: string;
  indicadoresEvaluacion: string;
  estrategiasDua?: string;
  [clave: string]: unknown;
}

export interface SemanaPlanificacion {
  id: string;
  planificacionId: string;
  numero: number;
  inicio: string;
  fin: string;
  contenido: ContenidoSemanaErca;
  version: number;
}

export interface ObservacionPlanificacion {
  id: string;
  planificacionId: string;
  autorUsuarioId: string;
  campo: string;
  texto: string;
  resuelta: boolean;
  version: number;
}

export interface Planificacion {
  id: string;
  asignacionId: string;
  unidad: number;
  titulo: string;
  estado: EstadoPlanificacion;
  datosInformativos: DatosInformativosPlanificacion;
  semanas?: SemanaPlanificacion[];
  observaciones?: ObservacionPlanificacion[];
  enviadaEn?: string | null;
  revisadaEn?: string | null;
  version: number;
}

export interface SolicitudPlanificacion {
  id?: string;
  asignacionId: string;
  unidad: number;
  titulo: string;
  datosInformativos: DatosInformativosPlanificacion;
}

export interface SolicitudActualizarPlanificacion {
  titulo: string;
  datosInformativos: DatosInformativosPlanificacion;
  semanas?: SemanaPlanificacion[];
  version: number;
}

export interface SolicitudEstadoPlanificacion {
  estado: EstadoPlanificacion;
  version: number;
}

export interface SolicitudObservacionPlanificacion {
  id?: string;
  campo: string;
  texto: string;
}

export interface FiltroPlanificaciones {
  asignacionId?: string;
  estado?: EstadoPlanificacion;
}

export type AccionHistorialPlanificacion =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE_LOGICAL'
  | 'APROBACION'
  | 'CAMBIO_APROBADA';

export interface EventoHistorialPlanificacion {
  id: string;
  entidad: string;
  entidadId: string;
  accion: AccionHistorialPlanificacion | string;
  valorAnterior: Record<string, unknown> | null;
  valorNuevo: Record<string, unknown> | null;
  usuarioId: string;
  nombreUsuario?: string;
  ocurridoEn: string;
}

const RUTA_PLANIFICACIONES = '/api/academico/planificaciones';
const RUTA_AUDITORIA_PLANIFICACION = '/api/academico/auditoria';

/**
 * Cliente HTTP para gestión de planificaciones microcurriculares ERCA (RF-09 a RF-14).
 */
export class ServicioPlanificacionesApi {
  private readonly cliente: ClienteHttp;

  constructor(cliente: ClienteHttp = clienteHttp) {
    this.cliente = cliente;
  }

  public listarPlanificaciones(
    filtro?: FiltroPlanificaciones,
  ): Promise<Planificacion[]> {
    const params = new URLSearchParams();
    if (filtro?.asignacionId?.trim()) {
      params.set('asignacionId', filtro.asignacionId.trim());
    }
    if (filtro?.estado) {
      params.set('estado', filtro.estado);
    }
    const query = params.toString();
    return this.cliente.get<Planificacion[]>(
      query ? `${RUTA_PLANIFICACIONES}?${query}` : RUTA_PLANIFICACIONES,
    );
  }

  public obtenerPlanificacion(id: string): Promise<Planificacion> {
    return this.cliente.get<Planificacion>(
      `${RUTA_PLANIFICACIONES}/${encodeURIComponent(id)}`,
    );
  }

  public crearPlanificacion(
    solicitud: SolicitudPlanificacion,
  ): Promise<Planificacion> {
    return this.cliente.post<Planificacion>(RUTA_PLANIFICACIONES, {
      ...solicitud,
      titulo: solicitud.titulo.trim(),
    });
  }

  public actualizarPlanificacion(
    id: string,
    solicitud: SolicitudActualizarPlanificacion,
  ): Promise<Planificacion> {
    return this.cliente.put<Planificacion>(
      `${RUTA_PLANIFICACIONES}/${encodeURIComponent(id)}`,
      {
        ...solicitud,
        titulo: solicitud.titulo.trim(),
      },
    );
  }

  public cambiarEstadoPlanificacion(
    id: string,
    solicitud: SolicitudEstadoPlanificacion,
  ): Promise<Planificacion> {
    return this.cliente.post<Planificacion>(
      `${RUTA_PLANIFICACIONES}/${encodeURIComponent(id)}/estado`,
      solicitud,
    );
  }

  public crearObservacionPlanificacion(
    id: string,
    solicitud: SolicitudObservacionPlanificacion,
  ): Promise<ObservacionPlanificacion> {
    return this.cliente.post<ObservacionPlanificacion>(
      `${RUTA_PLANIFICACIONES}/${encodeURIComponent(id)}/observaciones`,
      {
        ...solicitud,
        texto: solicitud.texto.trim(),
      },
    );
  }

  public listarHistorialPlanificacion(
    planificacionId: string,
  ): Promise<EventoHistorialPlanificacion[]> {
    const params = new URLSearchParams({
      entidad: 'PLANIFICACION',
      entidadId: planificacionId,
    });
    return this.cliente.get<EventoHistorialPlanificacion[]>(
      `${RUTA_AUDITORIA_PLANIFICACION}?${params.toString()}`,
    );
  }
}

export const servicioPlanificacionesApi = new ServicioPlanificacionesApi();
