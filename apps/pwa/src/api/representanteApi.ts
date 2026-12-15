import {
  servicioAsistenciaApi,
  type RegistroAsistencia,
  type ServicioAsistenciaApi,
} from './asistenciaApi';
import { ErrorHttpApi } from './clienteHttp';
import {
  servicioTableroEstudianteApi,
  type ServicioTableroEstudianteApi,
  type TableroEstudiante,
} from './tableroEstudianteApi';

export interface RepresentadoVinculado {
  id: string;
  matriculaId: string;
  nombres: string;
  apellidos: string;
  curso: string;
  parentesco: string;
}

export interface VistaCompletaRepresentante {
  representado: RepresentadoVinculado;
  tablero: TableroEstudiante;
  asistencias: RegistroAsistencia[];
}

function esErrorAutorizacion(error: unknown): error is ErrorHttpApi {
  return (
    error instanceof ErrorHttpApi &&
    (error.estado === 401 || error.estado === 403 || error.estado === 400)
  );
}

/**
 * Cliente compuesto para la Vista del Representante (RF-38): consolida tablero, notas, calendario y asistencias.
 */
export class ServicioRepresentanteApi {
  private readonly tableroApi: Pick<
    ServicioTableroEstudianteApi,
    'obtenerMiTablero'
  >;
  private readonly asistenciaApi: Pick<
    ServicioAsistenciaApi,
    'listarAsistencias'
  >;

  constructor(
    tableroApi: Pick<
      ServicioTableroEstudianteApi,
      'obtenerMiTablero'
    > = servicioTableroEstudianteApi,
    asistenciaApi: Pick<
      ServicioAsistenciaApi,
      'listarAsistencias'
    > = servicioAsistenciaApi,
  ) {
    this.tableroApi = tableroApi;
    this.asistenciaApi = asistenciaApi;
  }

  /**
   * Obtiene en paralelo el tablero (notas, horario, alertas y calendario) y las asistencias del representado.
   */
  public async obtenerVistaRepresentado(
    representado: RepresentadoVinculado,
  ): Promise<VistaCompletaRepresentante> {
    const [tablero, asistencias] = await Promise.all([
      this.tableroApi.obtenerMiTablero({ estudianteId: representado.id }),
      this.asistenciaApi
        .listarAsistencias({ matriculaId: representado.matriculaId })
        .catch((error) => {
          if (esErrorAutorizacion(error)) {
            throw error;
          }
          return [] as RegistroAsistencia[];
        }),
    ]);

    return {
      representado,
      tablero,
      asistencias: Array.isArray(asistencias) ? asistencias : [],
    };
  }
}

export const servicioRepresentanteApi = new ServicioRepresentanteApi();
