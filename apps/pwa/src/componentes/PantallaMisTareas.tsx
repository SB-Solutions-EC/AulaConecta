import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, ChevronRight, RefreshCw } from 'lucide-react';
import type { Materia } from '../api/academicoConfigApi';
import { misTareasApi, type MisTareasApi, type TareaDelEstudiante } from '../api/misTareasApi';
import type { EntregaTarea, TareaAcademica } from '../api/tareasApi';
import { VistaMateriaEstudiante } from './VistaMateriaEstudiante';

// Tareas, pruebas y proyectos del estudiante con datos reales (RF-19, RF-20): las actividades de su curso que
// registra el docente y, si ya las calificó, la nota y la retroalimentación. Solo consulta.
// Primero se ven las materias como tarjetas (como el aula virtual); al abrir una, sus actividades por trimestre y tipo.

/** Fondos de las tarjetas: cada materia toma siempre el mismo según su id. */
const FONDOS_MATERIA: ReadonlyArray<{ color: string; patron: string }> = [
  { color: '#0284c7', patron: 'radial-gradient(circle at 25% 25%, rgba(255,255,255,.18) 0 18%, transparent 19%), radial-gradient(circle at 75% 75%, rgba(0,0,0,.12) 0 22%, transparent 23%)' },
  { color: '#059669', patron: 'linear-gradient(45deg, rgba(255,255,255,.14) 25%, transparent 25% 50%, rgba(255,255,255,.14) 50% 75%, transparent 75%)' },
  { color: '#4f46e5', patron: 'repeating-linear-gradient(135deg, rgba(255,255,255,.12) 0 12px, transparent 12px 24px)' },
  { color: '#7c3aed', patron: 'radial-gradient(ellipse at 50% 120%, rgba(255,255,255,.22) 0 40%, transparent 41%)' },
  { color: '#0d9488', patron: 'linear-gradient(90deg, rgba(0,0,0,.1) 50%, transparent 50%), linear-gradient(rgba(255,255,255,.1) 50%, transparent 50%)' },
  { color: '#c2410c', patron: 'radial-gradient(circle, rgba(255,255,255,.2) 0 10%, transparent 11%)' },
  { color: '#be185d', patron: 'repeating-linear-gradient(45deg, rgba(255,255,255,.12) 0 10px, transparent 10px 20px)' },
  { color: '#475569', patron: 'radial-gradient(circle at 30% 40%, rgba(255,255,255,.2) 0 25%, transparent 26%), radial-gradient(circle at 70% 60%, rgba(255,255,255,.12) 0 30%, transparent 31%)' },
];

function fondoDe(materiaId: string): { backgroundColor: string; backgroundImage: string; backgroundSize: string } {
  let suma = 0;
  for (const letra of materiaId) suma = (suma * 31 + letra.charCodeAt(0)) >>> 0;
  const fondo = FONDOS_MATERIA[suma % FONDOS_MATERIA.length];
  return { backgroundColor: fondo.color, backgroundImage: fondo.patron, backgroundSize: '48px 48px' };
}

export interface ResumenMateria {
  materiaId: string;
  nombre: string;
  curso: string;
  total: number;
  porCalificar: number;
  promedio: number | null;
  /** Próxima actividad sin nota cuya fecha aún no pasa. */
  proxima: { titulo: string; fecha: string } | null;
}

/** Una fila por materia con lo que el estudiante necesita ver de un vistazo. */
export function resumirPorMateria(
  tareas: ReadonlyArray<TareaAcademica>,
  entregas: ReadonlyMap<string, EntregaTarea>,
  mapaMaterias: ReadonlyMap<string, string>,
  mapaCursos: ReadonlyMap<string, string>,
  hoy: string,
): ResumenMateria[] {
  const grupos = new Map<string, TareaAcademica[]>();
  for (const t of tareas) grupos.set(t.materiaId, [...(grupos.get(t.materiaId) ?? []), t]);
  return [...grupos]
    .map(([materiaId, lista]) => {
      const notas = lista.map((t) => entregas.get(t.id)?.calificacion).filter((n): n is number => typeof n === 'number');
      const proxima = lista
        .filter((t) => !entregas.has(t.id) && t.fechaEntrega >= hoy)
        .sort((a, b) => a.fechaEntrega.localeCompare(b.fechaEntrega))[0];
      return {
        materiaId,
        nombre: mapaMaterias.get(materiaId) ?? 'Materia',
        curso: mapaCursos.get(lista[0].cursoId) ?? '',
        total: lista.length,
        porCalificar: lista.length - notas.length,
        promedio: notas.length > 0 ? notas.reduce((a, b) => a + b, 0) / notas.length : null,
        proxima: proxima ? { titulo: proxima.titulo, fecha: proxima.fechaEntrega } : null,
      };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

const fechaCorta = (texto: string): string =>
  new Date(`${texto}T12:00:00`).toLocaleDateString('es-EC', { weekday: 'short', day: 'numeric', month: 'short' });

const hoyLocal = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function TarjetaMateria({ resumen, alAbrir }: Readonly<{ resumen: ResumenMateria; alAbrir: () => void }>) {
  const bajo = resumen.promedio !== null && resumen.promedio < 7;
  return (
    <button
      type="button"
      onClick={alAbrir}
      data-testid={`tarjeta-materia-${resumen.materiaId}`}
      aria-label={`Abrir ${resumen.nombre}: ${resumen.total} ${resumen.total === 1 ? 'actividad' : 'actividades'}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
    >
      <div className="relative h-24" style={fondoDe(resumen.materiaId)} aria-hidden="true">
        {resumen.porCalificar > 0 && (
          <span className="absolute right-3 top-3 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
            {resumen.porCalificar} por calificar
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">{resumen.nombre}</h3>
          <p className="text-xs uppercase tracking-wide text-slate-500">{resumen.curso}</p>
        </div>
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-slate-600">
            {resumen.total} {resumen.total === 1 ? 'actividad' : 'actividades'}
          </span>
          {resumen.promedio === null ? (
            <span className="text-xs text-slate-400">Sin notas aún</span>
          ) : (
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${bajo ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}
            >
              Promedio {resumen.promedio.toFixed(2)}
            </span>
          )}
        </div>
        {bajo && <p className="text-xs font-semibold text-rose-700">Requiere refuerzo: tu promedio está bajo 7.</p>}
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
          {resumen.proxima ? (
            <span className="flex min-w-0 items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Próxima: {resumen.proxima.titulo} · {fechaCorta(resumen.proxima.fecha)}
              </span>
            </span>
          ) : (
            <span>Sin actividades próximas</span>
          )}
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5" aria-hidden="true" />
        </div>
      </div>
    </button>
  );
}

export interface PropiedadesPantallaMisTareas {
  servicio?: Pick<MisTareasApi, 'listar'>;
  /** Fecha de hoy (AAAA-MM-DD), para decidir la próxima actividad; se inyecta en pruebas. */
  hoy?: string;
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

export function PantallaMisTareas({ servicio = misTareasApi, hoy = hoyLocal() }: Readonly<PropiedadesPantallaMisTareas> = {}) {
  const [filas, setFilas] = useState<TareaDelEstudiante[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // null = vista de tarjetas; si no, la materia abierta
  const [materiaAbierta, setMateriaAbierta] = useState<string | null>(null);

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

  const { tareas, entregas, mapaCursos, mapaMaterias } = useMemo(() => adaptarMisTareas(filas), [filas]);
  const materiasResumen = useMemo(() => resumirPorMateria(tareas, entregas, mapaMaterias, mapaCursos, hoy), [entregas, hoy, mapaCursos, mapaMaterias, tareas]);
  const abierta = materiasResumen.find((m) => m.materiaId === materiaAbierta) ?? null;
  const actividadesAbierta = useMemo(() => filas.filter((f) => f.materia.id === materiaAbierta), [filas, materiaAbierta]);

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
      {abierta === null ? (
        <section aria-labelledby="titulo-mis-materias" className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 id="titulo-mis-materias" className="text-lg font-bold text-slate-900">
                Mis materias
              </h2>
              <p className="text-sm text-slate-500">Elige una materia para ver sus tareas, pruebas y proyectos.</p>
            </div>
            <span className="text-xs text-slate-500">
              {materiasResumen.length} {materiasResumen.length === 1 ? 'materia' : 'materias'}
            </span>
          </div>
          {materiasResumen.length === 0 ? (
            <div data-testid="mis-tareas-vacio" className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
              Tus docentes todavía no han registrado actividades.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {materiasResumen.map((m) => (
                <TarjetaMateria key={m.materiaId} resumen={m} alAbrir={() => setMateriaAbierta(m.materiaId)} />
              ))}
            </div>
          )}
        </section>
      ) : (
        <VistaMateriaEstudiante
          key={abierta.materiaId}
          nombre={abierta.nombre}
          curso={abierta.curso}
          actividades={actividadesAbierta}
          hoy={hoy}
          estiloFranja={fondoDe(abierta.materiaId)}
          alVolver={() => setMateriaAbierta(null)}
        />
      )}
    </div>
  );
}
