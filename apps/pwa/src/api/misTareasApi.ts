import { clienteHttp, type ClienteHttp } from './clienteHttp';

/** Actividad del curso vista por el estudiante, con su nota si ya la tiene (GET /api/academico/mis-tareas). */
export interface TareaDelEstudiante {
  id: string;
  asignacionId: string;
  periodoId: string;
  /** Número del trimestre (1 a 3) */
  trimestre: number;
  tipo: 'TAREA' | 'PRUEBA' | 'PROYECTO';
  bloque: number | null;
  titulo: string;
  descripcion: string | null;
  fechaEntrega: string;
  enlaceRecurso: string | null;
  version: number;
  materia: { id: string; nombre: string };
  curso: { id: string; nivel: string; paralelo: string };
  estudiante: { id: string; nombres: string; apellidos: string };
  entrega: { id: string; nota: number; retroalimentacion: string | null; calificadoEn: string; version: number } | null;
}

export class MisTareasApi {
  constructor(private readonly cliente: ClienteHttp = clienteHttp) {}

  /** Actividades de los cursos del estudiante, la más reciente primero. */
  public async listar(): Promise<TareaDelEstudiante[]> {
    return this.cliente.get<TareaDelEstudiante[]>('/api/academico/mis-tareas');
  }
}

export const misTareasApi = new MisTareasApi();
