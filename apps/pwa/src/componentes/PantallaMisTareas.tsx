import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Materia } from '../api/academicoConfigApi';
import { misTareasApi, type MisTareasApi, type TareaDelEstudiante } from '../api/misTareasApi';
import type { EntregaTarea, EstadoEntregaTarea, TareaAcademica, TipoActividadAcademica } from '../api/tareasApi';
import { VistaTareasEstudiante, type ResumenEstudianteTareas } from './VistaTareasEstudiante';

// Tareas, pruebas y proyectos del estudiante con datos reales (RF-19, RF-20): las actividades de su curso que
// registra el docente y, si ya las calificó, la nota y la retroalimentación. Solo consulta.

export interface PropiedadesPantallaMisTareas {
  servicio?: Pick<MisTareasApi, 'listar'>;
}

/** Adapta la respuesta del servidor a lo que muestra la vista del estudiante. */
export function adaptarMisTareas(filas: ReadonlyArray<TareaDelEstudiante>): {
  tareas: TareaAcademica[];
  entregas: Map<string, EntregaTarea>;
  materias: Materia[];
  mapaCursos: Map<string, string>;
  mapaMaterias: Map<string, string>;
} {
  const tareas: TareaAcademica[] = [];
  const entregas = new Map<string, EntregaTarea>();
  const mapaCursos = new Map<string, string>();
  const mapaMaterias = new Map<string, string>();
  for (const fila of filas) {
    tareas.push({
      id: fila.id,
      titulo: fila.titulo,
      descripcion: fila.descripcion ?? '',
      tipo: fila.tipo,
      cursoId: fila.curso.id,
      materiaId: fila.materia.id,
      periodoId: fila.periodoId,
      fechaEntrega: fila.fechaEntrega,
      puntajeMaximo: 10,
      creadoPor: '',
      version: fila.version,
    });
    mapaCursos.set(fila.curso.id, `${fila.curso.nivel} ${fila.curso.paralelo}`);
    mapaMaterias.set(fila.materia.id, fila.materia.nombre);
    if (fila.entrega) {
      entregas.set(fila.id, {
        id: fila.entrega.id,
        tareaId: fila.id,
        estudianteId: fila.estudiante.id,
        nombreEstudiante: `${fila.estudiante.nombres} ${fila.estudiante.apellidos}`,
        comentario: '',
        estado: 'CALIFICADA',
        calificacion: fila.entrega.nota,
        observacionDocente: fila.entrega.retroalimentacion ?? undefined,
        version: fila.entrega.version,
      });
    }
  }
  const materias: Materia[] = [...mapaMaterias].map(([id, nombre]) => ({ id, codigo: '', nombre, area: null, version: 1 }));
  return { tareas, entregas, materias, mapaCursos, mapaMaterias };
}

export function PantallaMisTareas({ servicio = misTareasApi }: Readonly<PropiedadesPantallaMisTareas> = {}) {
  const [filas, setFilas] = useState<TareaDelEstudiante[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filtroTipo, setFiltroTipo] = useState<'TODAS' | TipoActividadAcademica>('TODAS');
  const [filtroEstado, setFiltroEstado] = useState<'TODAS' | EstadoEntregaTarea>('TODAS');
  const [filtroMateria, setFiltroMateria] = useState<'TODAS' | string>('TODAS');

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const lista = await servicio.listar();
      setFilas(Array.isArray(lista) ? lista : []);
    } catch {
      setError('No se pudieron cargar tus actividades. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setCargando(false);
    }
  }, [servicio]);

  useEffect(() => {
    cargar().catch(() => undefined);
  }, [cargar]);

  const { tareas, entregas, materias, mapaCursos, mapaMaterias } = useMemo(() => adaptarMisTareas(filas), [filas]);

  const tareasFiltradas = useMemo(
    () =>
      tareas.filter((t) => {
        if (filtroTipo !== 'TODAS' && t.tipo !== filtroTipo) return false;
        if (filtroMateria !== 'TODAS' && t.materiaId !== filtroMateria) return false;
        const estado: EstadoEntregaTarea = entregas.get(t.id)?.estado ?? 'PENDIENTE';
        return filtroEstado === 'TODAS' || estado === filtroEstado;
      }),
    [entregas, filtroEstado, filtroMateria, filtroTipo, tareas],
  );

  const resumen = useMemo<ResumenEstudianteTareas>(() => {
    const notas = tareas.map((t) => entregas.get(t.id)?.calificacion).filter((n): n is number => typeof n === 'number');
    return {
      pendientes: tareas.length - notas.length,
      entregadas: 0,
      calificadas: notas.length,
      promedioSobreDiez: notas.length > 0 ? notas.reduce((a, b) => a + b, 0) / notas.length : null,
    };
  }, [entregas, tareas]);

  if (cargando && filas.length === 0) {
    return (
      <p data-testid="mis-tareas-cargando" className="text-sm text-slate-500">
        Cargando tus actividades…
      </p>
    );
  }

  return (
    <div className="space-y-4" data-testid="pantalla-mis-tareas">
      {error && (
        <div role="alert" data-testid="mis-tareas-error" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              cargar().catch(() => undefined);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Reintentar
          </button>
        </div>
      )}
      <VistaTareasEstudiante
        tareas={tareas}
        tareasFiltradas={tareasFiltradas}
        materias={materias}
        mapaCursos={mapaCursos}
        mapaMaterias={mapaMaterias}
        entregaPorTareaEstudiante={entregas}
        resumen={resumen}
        filtroTipo={filtroTipo}
        filtroEstado={filtroEstado}
        filtroMateria={filtroMateria}
        alCambiarFiltroTipo={setFiltroTipo}
        alCambiarFiltroEstado={setFiltroEstado}
        alCambiarFiltroMateria={setFiltroMateria}
      />
    </div>
  );
}
