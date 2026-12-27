import { clienteHttp, ErrorHttpApi, type ClienteHttp } from './clienteHttp';

// Libreta de calificaciones (RF-17, RF-18) contra el contrato real de ms-academico:
//   GET /calificaciones?asignacionId&trimestre y PUT /calificaciones (uno por estudiante).
// La libreta trabaja con curso + materia + periodo; aquí se traduce a asignación + número de trimestre,
// y se completa la lista con todos los estudiantes del curso aunque aún no tengan notas.

export interface RegistroCalificacion {
  id: string;
  matriculaId: string;
  estudianteId: string;
  nombreEstudiante: string;
  materiaId: string;
  periodoId: string;
  bloque1: Array<number | null>;
  bloque2: Array<number | null>;
  refuerzo: number | null;
  proyecto: number | null;
  examen: number | null;
  /** Nota final y cualitativo que calculó el servidor; null si el estudiante aún no tiene calificación. */
  notaFinal?: number | null;
  cualitativo?: string | null;
  version: number;
  actualizadoEn?: string;
}

export interface SolicitudGuardarCalificacion {
  id?: string;
  matriculaId: string;
  materiaId: string;
  periodoId: string;
  bloque1: Array<number | null>;
  bloque2: Array<number | null>;
  refuerzo: number | null;
  proyecto: number | null;
  examen: number | null;
  version?: number;
}

export interface FiltroLibreta {
  cursoId: string;
  materiaId: string;
  periodoId: string;
}

/** Calificación tal como la guarda y devuelve el servidor. */
interface CalificacionServidor {
  id: string;
  asignacionId: string;
  matriculaId: string;
  trimestre: number;
  aportesBloque1: number[];
  aportesBloque2: number[];
  refuerzo: number | null;
  notaProyecto: number;
  notaExamen: number;
  notaFinal: number | null;
  cualitativo: string | null;
  version: number;
}

interface EstudianteServidor {
  matriculaId: string;
  estudiante: { id: string; nombres: string; apellidos: string };
}

/** Lo que se necesita para guardar después de haber cargado una libreta. */
interface ContextoLibreta {
  asignacionId: string;
  trimestre: number;
  nombres: Map<string, { estudianteId: string; nombre: string }>;
}

const RUTA = '/api/academico';

const sinNulos = (valores: ReadonlyArray<number | null>): number[] => valores.filter((v): v is number => typeof v === 'number');

export class ServicioCalificacionesApi {
  private readonly cliente: ClienteHttp;
  private readonly contextos = new Map<string, ContextoLibreta>();

  constructor(cliente: ClienteHttp = clienteHttp) {
    this.cliente = cliente;
  }

  private static clave(materiaId: string, periodoId: string): string {
    return `${materiaId}|${periodoId}`;
  }

  private aRegistro(
    cal: CalificacionServidor | undefined,
    est: { matriculaId: string; estudianteId: string; nombre: string },
    materiaId: string,
    periodoId: string,
  ): RegistroCalificacion {
    return {
      id: cal?.id ?? '',
      matriculaId: est.matriculaId,
      estudianteId: est.estudianteId,
      nombreEstudiante: est.nombre,
      materiaId,
      periodoId,
      bloque1: cal?.aportesBloque1 ?? [],
      bloque2: cal?.aportesBloque2 ?? [],
      refuerzo: cal?.refuerzo ?? null,
      proyecto: cal ? cal.notaProyecto : null,
      examen: cal ? cal.notaExamen : null,
      notaFinal: cal?.notaFinal ?? null,
      cualitativo: cal?.cualitativo ?? null,
      version: cal?.version ?? 0,
    };
  }

  /** Estudiantes del curso con sus notas del trimestre (vacías si aún no las tienen). */
  public async listarLibreta(filtro: FiltroLibreta): Promise<RegistroCalificacion[]> {
    const [asignaciones, cursos] = await Promise.all([
      this.cliente.get<Array<{ id: string; cursoId: string; materiaId: string }>>(`${RUTA}/asignaciones`),
      this.cliente.get<Array<{ id: string; anioLectivoId: string }>>(`${RUTA}/cursos`),
    ]);
    const asignacion = asignaciones.find((a) => a.cursoId === filtro.cursoId && a.materiaId === filtro.materiaId);
    const curso = cursos.find((c) => c.id === filtro.cursoId);
    if (!asignacion || !curso) {
      throw new ErrorHttpApi(404, 'SIN_ASIGNACION', 'No tienes asignada esa materia en ese curso.');
    }
    const periodos = await this.cliente.get<Array<{ id: string; numero: number }>>(
      `${RUTA}/periodos?${new URLSearchParams({ anioLectivoId: curso.anioLectivoId }).toString()}`,
    );
    const periodo = periodos.find((p) => p.id === filtro.periodoId);
    if (!periodo) {
      throw new ErrorHttpApi(404, 'SIN_TRIMESTRE', 'El trimestre elegido no es del año lectivo del curso.');
    }
    const [estudiantes, calificaciones] = await Promise.all([
      this.cliente.get<EstudianteServidor[]>(`${RUTA}/asignaciones/${encodeURIComponent(asignacion.id)}/estudiantes`),
      this.cliente.get<CalificacionServidor[]>(
        `${RUTA}/calificaciones?${new URLSearchParams({ asignacionId: asignacion.id, trimestre: String(periodo.numero) }).toString()}`,
      ),
    ]);
    const porMatricula = new Map(calificaciones.map((c) => [c.matriculaId, c]));
    const nombres = new Map(estudiantes.map((e) => [e.matriculaId, { estudianteId: e.estudiante.id, nombre: `${e.estudiante.apellidos} ${e.estudiante.nombres}` }]));
    this.contextos.set(ServicioCalificacionesApi.clave(filtro.materiaId, filtro.periodoId), { asignacionId: asignacion.id, trimestre: periodo.numero, nombres });
    return estudiantes.map((e) =>
      this.aRegistro(porMatricula.get(e.matriculaId), { matriculaId: e.matriculaId, ...nombres.get(e.matriculaId)! }, filtro.materiaId, filtro.periodoId),
    );
  }

  /**
   * Guarda cada estudiante con PUT /calificaciones. Si alguno no se puede guardar, sigue con los demás y al
   * final lanza un error que dice a quién y por qué; los guardados vuelven en `guardados` del error.
   */
  public async guardarLote(solicitudes: SolicitudGuardarCalificacion[]): Promise<RegistroCalificacion[]> {
    const guardados: RegistroCalificacion[] = [];
    const problemas: string[] = [];
    for (const s of solicitudes) {
      const contexto = this.contextos.get(ServicioCalificacionesApi.clave(s.materiaId, s.periodoId));
      const persona = contexto?.nombres.get(s.matriculaId);
      const nombre = persona?.nombre ?? 'Un estudiante';
      if (!contexto || !persona) {
        problemas.push(`${nombre}: recarga la libreta antes de guardar.`);
        continue;
      }
      if (s.proyecto === null || s.examen === null) {
        problemas.push(`${nombre}: falta la nota del ${s.proyecto === null ? 'proyecto' : 'examen'}.`);
        continue;
      }
      try {
        const cal = await this.cliente.put<CalificacionServidor>(`${RUTA}/calificaciones`, {
          asignacionId: contexto.asignacionId,
          matriculaId: s.matriculaId,
          trimestre: contexto.trimestre,
          aportesBloque1: sinNulos(s.bloque1),
          aportesBloque2: sinNulos(s.bloque2),
          refuerzo: s.refuerzo,
          notaProyecto: s.proyecto,
          notaExamen: s.examen,
          version: s.version ?? 0,
        });
        guardados.push(this.aRegistro(cal, { matriculaId: s.matriculaId, ...persona }, s.materiaId, s.periodoId));
      } catch (error) {
        problemas.push(`${nombre}: ${explicar(error)}`);
      }
    }
    if (problemas.length > 0) {
      const error = new ErrorHttpApi(
        400,
        'GUARDADO_PARCIAL',
        `Se guardaron ${guardados.length} de ${solicitudes.length}. No se pudo guardar: ${problemas.join(' ')}`,
        problemas,
      ) as ErrorHttpApi & { guardados: RegistroCalificacion[] };
      error.guardados = guardados;
      throw error;
    }
    return guardados;
  }
}

function explicar(error: unknown): string {
  if (error instanceof ErrorHttpApi) {
    if (error.estado === 409) return 'otra persona la cambió mientras editabas; recarga la libreta.';
    if (error.estado === 403) return 'no tienes permiso para calificar esta materia.';
    if (error.estado === 400) return 'hay una nota fuera de rango o con más de dos decimales.';
  }
  return 'no hubo respuesta del servidor; revisa tu conexión.';
}

export const servicioCalificacionesApi = new ServicioCalificacionesApi();
