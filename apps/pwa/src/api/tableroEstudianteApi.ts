import { clienteHttp, type ClienteHttp } from './clienteHttp';

export type CodigoHoraClase = 'h1' | 'h2' | 'h3' | 'h4' | 'h5';

export interface AlertaPromedioBajo {
  materia: string;
  notaFinal: number;
}

export interface CalificacionTableroEstudiante {
  id: string;
  asignacionId: string;
  materia?: string;
  trimestre: 1 | 2 | 3;
  notaFinal: number;
  cualitativo: string;
}

export interface BloqueHorarioEstudiante {
  id?: string;
  dia: 1 | 2 | 3 | 4 | 5;
  hora: CodigoHoraClase;
  materia?: string;
  docente?: string;
  aula?: string;
}

export interface ActividadCalendarioEstudiante {
  id: string;
  titulo: string;
  tipo: 'TAREA' | 'PRUEBA' | 'PROYECTO';
  materia: string;
  fechaEntrega: string;
  entregada?: boolean;
}

export interface TableroEstudiante {
  estudianteId: string;
  nombreEstudiante?: string;
  promedioGeneral: number;
  porcentajeAsistencia: number;
  alertasPromedioBajo: AlertaPromedioBajo[];
  calificaciones: CalificacionTableroEstudiante[];
  horario: BloqueHorarioEstudiante[];
  actividadesProximas?: ActividadCalendarioEstudiante[];
}

export interface FiltroMiTablero {
  estudianteId?: string;
}

const RUTA_MI_TABLERO = '/api/academico/reportes/mi-tablero';

/**
 * Cliente HTTP del tablero, horario y calendario para Estudiante y Representante (RF-28, RF-37, RF-38).
 */
export class ServicioTableroEstudianteApi {
  private readonly cliente: ClienteHttp;

  constructor(cliente: ClienteHttp = clienteHttp) {
    this.cliente = cliente;
  }

  /**
   * Obtiene el tablero consolidado del estudiante autenticado o del representado indicado por `estudianteId`.
   */
  public obtenerMiTablero(
    filtro?: FiltroMiTablero,
  ): Promise<TableroEstudiante> {
    const estudianteId = filtro?.estudianteId?.trim();
    const ruta = estudianteId
      ? `${RUTA_MI_TABLERO}?${new URLSearchParams({ estudianteId }).toString()}`
      : RUTA_MI_TABLERO;
    return this.cliente.get<TableroEstudiante>(ruta);
  }
}

export const servicioTableroEstudianteApi = new ServicioTableroEstudianteApi();
