import { clienteHttp, type ClienteHttp } from './clienteHttp';

export interface CursoTableroInstitucional {
  cursoId: string;
  nombre: string;
  promedio: number;
  enRiesgo: number;
}

export interface TableroInstitucional {
  totalEstudiantes: number;
  promedioGeneral: number;
  porcentajeAsistencia: number;
  planificacionesPendientes: number;
  cursos: CursoTableroInstitucional[];
}

export interface FiltroTableroInstitucional {
  anioLectivoId?: string;
}

const RUTA_TABLERO_INSTITUCIONAL =
  '/api/academico/reportes/tablero-institucional';

/**
 * Cliente HTTP del tablero institucional para el Administrador (RF-25).
 */
export class ServicioTableroAdministradorApi {
  private readonly cliente: ClienteHttp;

  constructor(cliente: ClienteHttp = clienteHttp) {
    this.cliente = cliente;
  }

  /**
   * Consulta los indicadores institucionales agregados, opcionalmente filtrados por año lectivo.
   */
  public obtenerTableroInstitucional(
    filtro?: FiltroTableroInstitucional,
  ): Promise<TableroInstitucional> {
    const anioLectivoId = filtro?.anioLectivoId?.trim();
    const ruta = anioLectivoId
      ? `${RUTA_TABLERO_INSTITUCIONAL}?${new URLSearchParams({ anioLectivoId }).toString()}`
      : RUTA_TABLERO_INSTITUCIONAL;
    return this.cliente.get<TableroInstitucional>(ruta);
  }
}

export const servicioTableroAdministradorApi =
  new ServicioTableroAdministradorApi();
