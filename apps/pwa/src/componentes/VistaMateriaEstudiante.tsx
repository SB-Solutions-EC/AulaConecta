import { useId, useMemo, useState } from 'react';
import { ArrowLeft, ChevronDown, ExternalLink, FileUp, FolderKanban, ListChecks, MessageSquareText } from 'lucide-react';
import type { TareaDelEstudiante } from '../api/misTareasApi';

// Una materia del estudiante ordenada como el aula virtual: pestañas por trimestre y, dentro, secciones por tipo
// (talleres y tareas, pruebas, proyectos). Cada fila se despliega para ver la descripción y la retroalimentación.

type Tipo = TareaDelEstudiante['tipo'];

const TRIMESTRES: ReadonlyArray<{ numero: number; nombre: string }> = [
  { numero: 1, nombre: 'Primer trimestre' },
  { numero: 2, nombre: 'Segundo trimestre' },
  { numero: 3, nombre: 'Tercer trimestre' },
];
/** Pestaña de respaldo: si el servidor no envía el trimestre, la actividad no se pierde de vista */
const SIN_TRIMESTRE = 0;

const trimestreDe = (a: TareaDelEstudiante): number =>
  typeof a.trimestre === 'number' && a.trimestre >= 1 && a.trimestre <= 3 ? a.trimestre : SIN_TRIMESTRE;

const SECCIONES: ReadonlyArray<{ tipo: Tipo; titulo: string; Icono: typeof FileUp; claseIcono: string }> = [
  { tipo: 'TAREA', titulo: 'Talleres y tareas', Icono: FileUp, claseIcono: 'text-sky-600 bg-sky-50 border-sky-200' },
  { tipo: 'PRUEBA', titulo: 'Pruebas y evaluaciones', Icono: ListChecks, claseIcono: 'text-amber-600 bg-amber-50 border-amber-200' },
  { tipo: 'PROYECTO', titulo: 'Proyectos', Icono: FolderKanban, claseIcono: 'text-violet-600 bg-violet-50 border-violet-200' },
];

const fechaLarga = (texto: string): string =>
  new Date(`${texto}T12:00:00`).toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** Pestaña inicial: la de la próxima actividad sin nota; si no hay, el último trimestre con actividades. */
export function trimestreInicial(actividades: ReadonlyArray<TareaDelEstudiante>, hoy: string): number {
  const proxima = actividades
    .filter((a) => !a.entrega && a.fechaEntrega >= hoy)
    .sort((a, b) => a.fechaEntrega.localeCompare(b.fechaEntrega))[0];
  if (proxima) return trimestreDe(proxima);
  if (actividades.length > 0 && actividades.every((a) => trimestreDe(a) === SIN_TRIMESTRE)) return SIN_TRIMESTRE;
  return actividades.reduce((max, a) => Math.max(max, trimestreDe(a)), 1);
}

export interface PropiedadesVistaMateriaEstudiante {
  nombre: string;
  curso: string;
  actividades: ReadonlyArray<TareaDelEstudiante>;
  hoy: string;
  /** Franja de color de la materia (la misma de su tarjeta) */
  estiloFranja: React.CSSProperties;
  alVolver: () => void;
}

function FilaActividad({ actividad, Icono, claseIcono }: Readonly<{ actividad: TareaDelEstudiante; Icono: typeof FileUp; claseIcono: string }>) {
  const [abierta, setAbierta] = useState(false);
  const idDetalle = useId();
  const nota = actividad.entrega?.nota ?? null;
  const tieneDetalle = Boolean(actividad.descripcion || actividad.enlaceRecurso || actividad.entrega?.retroalimentacion);
  return (
    <li className="border-b border-slate-200 last:border-b-0">
      <button
        type="button"
        onClick={() => setAbierta((v) => !v)}
        aria-expanded={abierta}
        aria-controls={idDetalle}
        data-testid={`actividad-${actividad.id}`}
        className="flex w-full items-start gap-4 px-2 py-4 text-left hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg cursor-pointer"
      >
        <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${claseIcono}`} aria-hidden="true">
          <Icono className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base text-slate-900">{actividad.titulo}</span>
          <span className="mt-1 block text-sm text-slate-600">
            <strong className="font-semibold text-slate-700">Entrega:</strong> {fechaLarga(actividad.fechaEntrega)}
            {actividad.bloque !== null && <span className="ml-3 text-slate-500">· Aporte del bloque {actividad.bloque}</span>}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {nota === null ? (
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">Por calificar</span>
          ) : (
            <span
              className={`rounded-full px-2.5 py-1 text-sm font-bold ${nota < 7 ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}
              aria-label={`Nota ${nota.toFixed(2)} sobre 10`}
            >
              {nota.toFixed(2)}
            </span>
          )}
          <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${abierta ? 'rotate-180' : ''}`} aria-hidden="true" />
        </span>
      </button>
      {abierta && (
        <div id={idDetalle} className="mb-4 ml-16 mr-2 space-y-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
          {actividad.descripcion && <p className="whitespace-pre-line">{actividad.descripcion}</p>}
          {actividad.enlaceRecurso && (
            <a
              href={actividad.enlaceRecurso}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-indigo-700 hover:underline"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Abrir recurso
            </a>
          )}
          {actividad.entrega?.retroalimentacion && (
            <div className="rounded-lg border border-indigo-100 bg-white p-3">
              <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-indigo-700">
                <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                Retroalimentación del docente
              </p>
              <p className="whitespace-pre-line">{actividad.entrega.retroalimentacion}</p>
            </div>
          )}
          {!tieneDetalle && <p className="text-slate-500">El docente no agregó indicaciones para esta actividad.</p>}
        </div>
      )}
    </li>
  );
}

export function VistaMateriaEstudiante({ nombre, curso, actividades, hoy, estiloFranja, alVolver }: Readonly<PropiedadesVistaMateriaEstudiante>) {
  const [trimestre, setTrimestre] = useState(() => trimestreInicial(actividades, hoy));
  const idPanel = useId();

  const porTrimestre = useMemo(() => {
    const mapa = new Map<number, TareaDelEstudiante[]>();
    for (const a of actividades) mapa.set(trimestreDe(a), [...(mapa.get(trimestreDe(a)) ?? []), a]);
    for (const lista of mapa.values()) lista.sort((a, b) => a.fechaEntrega.localeCompare(b.fechaEntrega) || a.titulo.localeCompare(b.titulo, 'es'));
    return mapa;
  }, [actividades]);

  const delTrimestre = porTrimestre.get(trimestre) ?? [];
  const notas = actividades.map((a) => a.entrega?.nota).filter((n): n is number => typeof n === 'number');
  const promedio = notas.length > 0 ? notas.reduce((x, y) => x + y, 0) / notas.length : null;

  return (
    <section aria-labelledby="titulo-materia-abierta" className="space-y-6" data-testid="vista-materia-estudiante">
      <button
        type="button"
        onClick={alVolver}
        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Mis materias
      </button>

      <header className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="h-3" style={estiloFranja} aria-hidden="true" />
        <div className="flex flex-wrap items-end justify-between gap-4 p-5">
          <div>
            <h2 id="titulo-materia-abierta" className="text-2xl font-bold uppercase tracking-wide text-slate-800 sm:text-3xl">
              {nombre}
            </h2>
            <p className="mt-1 text-sm uppercase tracking-wide text-slate-500">{curso}</p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">
              {notas.length} de {actividades.length} calificadas
            </span>
            {promedio !== null && (
              <span className={`rounded-full px-3 py-1 font-bold ${promedio < 7 ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>
                Promedio {promedio.toFixed(2)}
              </span>
            )}
          </div>
        </div>
      </header>

      <div role="tablist" aria-label="Trimestres" className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {[...TRIMESTRES, ...(porTrimestre.has(SIN_TRIMESTRE) ? [{ numero: SIN_TRIMESTRE, nombre: 'Sin trimestre' }] : [])].map((t) => {
          const activo = t.numero === trimestre;
          const cantidad = porTrimestre.get(t.numero)?.length ?? 0;
          return (
            <button
              key={t.numero}
              type="button"
              role="tab"
              id={`${idPanel}-tab-${t.numero}`}
              aria-selected={activo}
              aria-controls={idPanel}
              onClick={() => setTrimestre(t.numero)}
              className={`-mb-px whitespace-nowrap border-b-2 px-4 py-3 text-base transition-colors cursor-pointer ${
                activo ? 'border-indigo-600 font-semibold text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.nombre}
              <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{cantidad}</span>
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={idPanel} aria-labelledby={`${idPanel}-tab-${trimestre}`} className="space-y-8">
        {delTrimestre.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            No hay actividades en este trimestre.
          </p>
        ) : (
          SECCIONES.map(({ tipo, titulo, Icono, claseIcono }) => {
            const lista = delTrimestre.filter((a) => a.tipo === tipo);
            if (lista.length === 0) return null;
            return (
              <section key={tipo} aria-label={titulo} data-testid={`seccion-${tipo}`}>
                <h3 className="border-b border-slate-200 pb-3 text-lg font-bold uppercase italic text-slate-700">
                  {titulo}
                  <span className="ml-2 text-sm font-semibold not-italic text-slate-400">({lista.length})</span>
                </h3>
                <ul>
                  {lista.map((a) => (
                    <FilaActividad key={`${a.id}-${a.estudiante.id}`} actividad={a} Icono={Icono} claseIcono={claseIcono} />
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </div>
    </section>
  );
}
