import { clienteHttp, type ClienteHttp } from './clienteHttp';

export type CodigoEstandar = 'DA' | 'AA' | 'PA' | 'NA';

export interface DistribucionEstandares {
  DA: number;
  AA: number;
  PA: number;
  NA: number;
}

export interface ReporteEstandares {
  asignacionId: string;
  trimestre: 1 | 2 | 3;
  totalEstudiantes: number;
  distribucion: DistribucionEstandares;
}

export interface FiltroReporteEstandares {
  asignacionId: string;
  trimestre: 1 | 2 | 3;
}

const RUTA_ESTANDARES = '/api/academico/reportes/estandares';

export class ServicioReportesEstandaresApi {
  private readonly cliente: ClienteHttp;

  constructor(cliente: ClienteHttp = clienteHttp) {
    this.cliente = cliente;
  }

  public obtenerReporteEstandares(
    filtro: FiltroReporteEstandares,
  ): Promise<ReporteEstandares> {
    const params = new URLSearchParams({
      asignacionId: filtro.asignacionId,
      trimestre: String(filtro.trimestre),
    });
    return this.cliente.get<ReporteEstandares>(
      `${RUTA_ESTANDARES}?${params.toString()}`,
    );
  }
}

export const servicioReportesEstandaresApi = new ServicioReportesEstandaresApi();
