import { useEffect, useMemo, useState } from 'react';
import { AlertOctagon, ArrowRight, CalendarX2, CheckCircle2, TrendingDown } from 'lucide-react';
import { clienteHttp } from '../api/clienteHttp';
import type { AlertaAcademica } from '../api/alertasApi';

// Inicio del representante: una tarjeta por representado. Si alguno tiene una nota menor a 7 (o faltas,
// cuando el registro de asistencia esté disponible) la tarjeta lo dice en grande y en rojo, para que no pase
// desapercibido; si va bien, en verde.

interface PersonaApi {
  id: string;
  nombres: string;
  apellidos: string;
}

interface MatriculaApi {
  estudianteId: string;
  cursoId: string;
  estado: string;
}

interface CursoApi {
  id: string;
  nivel: string;
  paralelo: string;
}

export interface Representado {
  id: string;
  nombres: string;
  apellidos: string;
  curso: string | null;
}

/** Faltas sin justificar: llegarán por /alertas cuando exista el registro de asistencia (T1123-M). */
export interface FaltaSinJustificar {
  estudianteId: string;
  materia: string;
  fecha: string;
}

export async function cargarRepresentados(): Promise<Representado[]> {
  const [personas, matriculas, cursos] = await Promise.all([
    clienteHttp.get<PersonaApi[]>('/api/academico/personas?tipo=ESTUDIANTE'),
    clienteHttp.get<MatriculaApi[]>('/api/academico/matriculas').catch(() => [] as MatriculaApi[]),
    clienteHttp.get<CursoApi[]>('/api/academico/cursos').catch(() => [] as CursoApi[]),
  ]);
  const nombreCurso = new Map((Array.isArray(cursos) ? cursos : []).map((c) => [c.id, `${c.nivel} ${c.paralelo}`]));
  const cursoDe = new Map(
    (Array.isArray(matriculas) ? matriculas : []).filter((m) => m.estado === 'ACTIVA').map((m) => [m.estudianteId, nombreCurso.get(m.cursoId) ?? null]),
  );
  return (Array.isArray(personas) ? personas : []).map((p) => ({ id: p.id, nombres: p.nombres, apellidos: p.apellidos, curso: cursoDe.get(p.id) ?? null }));
}

function iniciales(r: { nombres: string; apellidos: string }): string {
  return `${r.nombres.charAt(0)}${r.apellidos.charAt(0)}`.toUpperCase();
}

interface PropiedadesPanelRepresentante {
  alertas: AlertaAcademica[];
  faltas?: FaltaSinJustificar[];
  alVerNotas: () => void;
  /** Para pruebas: evita la consulta al servidor. */
  representadosIniciales?: Representado[];
}

export function PanelRepresentante({ alertas, faltas = [], alVerNotas, representadosIniciales }: Readonly<PropiedadesPanelRepresentante>) {
  const [representados, setRepresentados] = useState<Representado[]>(representadosIniciales ?? []);
  const [cargando, setCargando] = useState<boolean>(!representadosIniciales);

  useEffect(() => {
    if (representadosIniciales) {
      return;
    }
    let vigente = true;
    cargarRepresentados()
      .then((lista) => vigente && setRepresentados(lista))
      .catch(() => undefined)
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [representadosIniciales]);

  // Si la lista no llegó, se arma con los estudiantes que aparecen en las alertas
  const lista = useMemo<Representado[]>(() => {
    if (representados.length > 0) {
      return representados;
    }
    const vistos = new Map<string, Representado>();
    for (const a of alertas) {
      vistos.set(a.estudiante.id, { ...a.estudiante, curso: `${a.curso.nivel} ${a.curso.paralelo}` });
    }
    return [...vistos.values()];
  }, [representados, alertas]);

  const conProblemas = lista.filter((r) => alertas.some((a) => a.estudiante.id === r.id) || faltas.some((f) => f.estudianteId === r.id));

  if (cargando && lista.length === 0) {
    return <div className="h-40 animate-pulse rounded-2xl bg-slate-200/60" aria-label="Cargando representados" />;
  }

  return (
    <section aria-label="Tus representados" className="space-y-4" data-testid="panel-representante">
      {conProblemas.length > 0 && (
        <div
          role="alert"
          data-testid="banda-atencion-representante"
          className="flex items-center gap-4 rounded-2xl bg-rose-600 px-5 py-4 text-white shadow-flotante"
        >
          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15">
            <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-white/25 motion-reduce:hidden" />
            <AlertOctagon className="relative h-6 w-6" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold leading-tight">
              {conProblemas.length === 1
                ? `${conProblemas[0].nombres} necesita tu atención`
                : `${conProblemas.length} de tus representados necesitan tu atención`}
            </p>
            <p className="text-sm text-rose-100">Revisa sus notas y conversa con su docente lo antes posible.</p>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {lista.map((r) => {
          const notasBajas = alertas.filter((a) => a.estudiante.id === r.id);
          const faltasDe = faltas.filter((f) => f.estudianteId === r.id);
          const enRiesgo = notasBajas.length > 0 || faltasDe.length > 0;
          return (
            <article
              key={r.id}
              data-testid={`tarjeta-representado-${r.id}`}
              data-estado={enRiesgo ? 'atencion' : 'bien'}
              className={`overflow-hidden rounded-2xl border bg-white shadow-tarjeta ${enRiesgo ? 'border-rose-300 ring-1 ring-rose-200' : 'border-slate-200'}`}
            >
              <div className={`flex items-center gap-3 px-5 py-4 ${enRiesgo ? 'bg-rose-50' : ''}`}>
                <span
                  aria-hidden="true"
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${enRiesgo ? 'bg-rose-600 text-white' : 'bg-emerald-100 text-emerald-800'}`}
                >
                  {iniciales(r)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-900">
                    {r.nombres} {r.apellidos}
                  </p>
                  <p className="text-sm text-slate-500">{r.curso ?? 'Sin curso asignado'}</p>
                </div>
                {enRiesgo ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-white">
                    Requiere atención
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Va bien
                  </span>
                )}
              </div>

              {enRiesgo ? (
                <div className="space-y-3 px-5 pb-5 pt-1">
                  {notasBajas.map((a) => (
                    <div key={a.calificacionId} className="flex items-center gap-4 rounded-xl border border-rose-200 bg-white p-4">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-rose-100">
                        <TrendingDown className="h-5 w-5 text-rose-600" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900">{a.materia.nombre}</p>
                        <p className="text-sm text-rose-700">Promedio menor a 7 · Trimestre {a.trimestre}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-3xl font-bold leading-none tabular-nums text-rose-600">{a.notaFinal.toFixed(2)}</p>
                        <p className="mt-1 text-xs font-medium text-slate-500">{a.cualitativo ?? ''} · mínimo 7.00</p>
                      </div>
                    </div>
                  ))}
                  {faltasDe.map((f) => (
                    <div key={`${f.materia}-${f.fecha}`} className="flex items-center gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-100">
                        <CalendarX2 className="h-5 w-5 text-amber-700" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900">Faltó a {f.materia}</p>
                        <p className="text-sm text-amber-800">{f.fecha} · sin justificar</p>
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={alVerNotas}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-rose-600 text-sm font-semibold text-white transition-colors hover:bg-rose-700 cursor-pointer"
                  >
                    Ver todas sus notas
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <p className="px-5 pb-5 text-sm text-slate-600">Ninguna materia por debajo de 7 y sin faltas pendientes de justificar.</p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
