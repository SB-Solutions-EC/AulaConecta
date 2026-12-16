import { clienteHttp, type ClienteHttp } from './clienteHttp';

/** Nota de una tarea, prueba o proyecto registrada por el docente (GET /api/academico/notas-tareas). */
export interface NotaTarea {
  id: string;
  tareaId: string;
  matriculaId: string;
  nota: number;
  retroalimentacion: string | null;
  version: number;
  calificadoEn: string;
  tarea: { id: string; titulo: string; tipo: 'TAREA' | 'PRUEBA' | 'PROYECTO'; fechaEntrega: string };
  materia: { id: string; nombre: string };
  estudiante: { id: string; nombres: string; apellidos: string };
}

export class NotasTareasApi {
  constructor(private readonly cliente: ClienteHttp = clienteHttp) {}

  /** Notas del estudiante o de los representados, la más reciente primero. */
  public async listar(): Promise<NotaTarea[]> {
    return this.cliente.get<NotaTarea[]>('/api/academico/notas-tareas');
  }
}

export const notasTareasApi = new NotasTareasApi();
