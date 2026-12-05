import type {
  CantidadPorcentaje,
  NivelLogro,
} from '@aulaconecta/calculo-notas';
import { clienteHttp, type ClienteHttp } from './clienteHttp';

export type { CantidadPorcentaje, NivelLogro };

export interface ReporteValoracionLogros {
  asignacionId: string;
  trimestre: 1 | 2 | 3;
  niveles: Record<NivelLogro, CantidadPorcentaje>;
  total: number;
  promedioCurso: number | null;
  conRefuerzo: number;
  aprobados: number;
  enRiesgo: number;
  sinDatos: boolean;
}

export interface FiltroValoracionLogros {
  asignacionId: string;
  trimestre: 1 | 2 | 3;
}

const RUTA_VALORACION_LOGROS = '/api/academico/reportes/valoracion-logros';

export class ServicioValoracionLogrosApi {
  private readonly cliente: ClienteHttp;

  constructor(cliente: ClienteHttp = clienteHttp) {
    this.cliente = cliente;
  }

  public obtenerValoracionLogros(
    filtro: FiltroValoracionLogros,
  ): Promise<ReporteValoracionLogros> {
    const params = new URLSearchParams({
      asignacionId: filtro.asignacionId,
      trimestre: String(filtro.trimestre),
    });
    return this.cliente.get<ReporteValoracionLogros>(
      `${RUTA_VALORACION_LOGROS}?${params.toString()}`,
    );
  }
}

export const servicioValoracionLogrosApi = new ServicioValoracionLogrosApi();
