import { clienteHttp, type ClienteHttp } from './clienteHttp';

// Cliente de la pantalla "Calificar tareas" del docente (RF-20, T1120-M), con el contrato real de
// ms-academico: asignaciones del docente → tareas de la asignación → estudiantes del curso y sus notas.

const BASE = '/api/academico';

export interface AsignacionDocente {
  id: string;
  materiaId: string;
  cursoId: string;
}

export interface TareaAsignacion {
  id: string;
  asignacionId: string;
  tipo: 'TAREA' | 'PRUEBA' | 'PROYECTO';
  bloque: number | null;
  titulo: string;
  descripcion: string | null;
  fechaEntrega: string;
  version: number;
}

export interface EstudianteCurso {
  matriculaId: string;
  estudiante: { id: string; nombres: string; apellidos: string };
}

export interface NotaEntrega {
  id: string;
  tareaId: string;
  matriculaId: string;
  nota: number;
  retroalimentacion: string | null;
  version: number;
  calificadoEn?: string;
}

export interface SolicitudNotaEntrega {
  matriculaId: string;
  nota: number;
  retroalimentacion: string | null;
  /** Versión vigente de la nota (0 si todavía no tiene). */
  version: number;
}

export interface Trimestre {
  id: string;
  numero: number;
  inicio: string;
  fin: string;
  cerrado: boolean;
}

/** Cuerpo de POST /tareas (SolicitudTarea del contrato). */
export interface SolicitudNuevaTarea {
  asignacionId: string;
  periodoId: string;
  tipo: TareaAsignacion['tipo'];
  bloque: number | null;
  titulo: string;
  descripcion: string | null;
  fechaEntrega: string;
  enlaceRecurso: string | null;
}

const lista = <T,>(valor: unknown): T[] => (Array.isArray(valor) ? (valor as T[]) : []);
const id = (valor: string): string => encodeURIComponent(valor);

export class CalificarTareasApi {
  constructor(private readonly cliente: ClienteHttp = clienteHttp) {}

  async asignaciones(): Promise<AsignacionDocente[]> {
    return lista(await this.cliente.get<AsignacionDocente[]>(`${BASE}/asignaciones`));
  }

  /** Nombres de cursos y materias para mostrar las asignaciones ("Matemática · 8vo EGB A"). */
  async nombres(): Promise<{ cursos: Map<string, string>; materias: Map<string, string>; anioDeCurso: Map<string, string> }> {
    type CursoApi = { id: string; nivel: string; paralelo: string; anioLectivoId: string };
    const [cursos, materias] = await Promise.all([
      this.cliente.get<CursoApi[]>(`${BASE}/cursos`).catch(() => []),
      this.cliente.get<{ id: string; nombre: string }[]>(`${BASE}/materias`).catch(() => []),
    ]);
    return {
      cursos: new Map(lista<CursoApi>(cursos).map((c) => [c.id, `${c.nivel} ${c.paralelo}`])),
      materias: new Map(lista<{ id: string; nombre: string }>(materias).map((m) => [m.id, m.nombre])),
      anioDeCurso: new Map(lista<CursoApi>(cursos).map((c) => [c.id, c.anioLectivoId])),
    };
  }

  /** Trimestres del año lectivo del curso (la fecha de entrega debe caer dentro de uno). */
  async trimestres(anioLectivoId: string): Promise<Trimestre[]> {
    return lista(await this.cliente.get<Trimestre[]>(`${BASE}/periodos?anioLectivoId=${id(anioLectivoId)}`));
  }

  crearTarea(solicitud: SolicitudNuevaTarea): Promise<TareaAsignacion> {
    return this.cliente.post<TareaAsignacion>(`${BASE}/tareas`, solicitud);
  }

  async tareas(asignacionId: string): Promise<TareaAsignacion[]> {
    return lista(await this.cliente.get<TareaAsignacion[]>(`${BASE}/tareas?asignacionId=${id(asignacionId)}`));
  }

  async estudiantes(asignacionId: string): Promise<EstudianteCurso[]> {
    return lista(await this.cliente.get<EstudianteCurso[]>(`${BASE}/asignaciones/${id(asignacionId)}/estudiantes`));
  }

  async notas(tareaId: string): Promise<NotaEntrega[]> {
    return lista(await this.cliente.get<NotaEntrega[]>(`${BASE}/tareas/${id(tareaId)}/entregas`));
  }

  calificar(tareaId: string, solicitud: SolicitudNotaEntrega): Promise<NotaEntrega> {
    return this.cliente.put<NotaEntrega>(`${BASE}/tareas/${id(tareaId)}/entregas`, solicitud);
  }
}

export const calificarTareasApi = new CalificarTareasApi();
