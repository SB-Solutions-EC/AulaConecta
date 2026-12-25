import { clienteHttp, type ClienteHttp } from './clienteHttp';

/** Materia con nota final menor a 7 (GET /api/academico/alertas). */
export interface AlertaAcademica {
  calificacionId: string;
  estudiante: { id: string; nombres: string; apellidos: string };
  materia: { id: string; nombre: string };
  curso: { id: string; nivel: string; paralelo: string };
  trimestre: number;
  notaFinal: number;
  cualitativo: string | null;
}

export class AlertasApi {
  constructor(private readonly cliente: ClienteHttp = clienteHttp) {}

  /** Alertas de quien inició sesión. La secretaría no ve notas: para ella no se consulta. */
  public async listar(): Promise<AlertaAcademica[]> {
    return this.cliente.get<AlertaAcademica[]>('/api/academico/alertas');
  }
}

export const alertasApi = new AlertasApi();
