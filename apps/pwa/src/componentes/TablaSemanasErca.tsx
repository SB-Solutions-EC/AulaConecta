import { CalendarRange, Plus, Trash2 } from 'lucide-react';
import type {
  ContenidoSemanaErca,
  SemanaPlanificacion,
} from '../api/planificacionesApi';

export interface PropiedadesTablaSemanasErca {
  semanas: ReadonlyArray<SemanaPlanificacion>;
  planificacionId: string;
  soloLectura?: boolean;
  camposObservados?: ReadonlySet<string>;
  campoEnfocado?: string | null;
  alCambiarSemanas: (nuevasSemanas: SemanaPlanificacion[]) => void;
}

const FASES_ERCA: ReadonlyArray<{
  clave: 'experiencia' | 'reflexion' | 'conceptualizacion' | 'aplicacion';
  etiqueta: string;
  placeholder: string;
}> = [
  {
    clave: 'experiencia',
    etiqueta: 'Experiencia concreta',
    placeholder: 'Actividades iniciales de exploración o vivencia previa…',
  },
  {
    clave: 'reflexion',
    etiqueta: 'Reflexión',
    placeholder: 'Preguntas guía, análisis o diálogo reflexivo…',
  },
  {
    clave: 'conceptualizacion',
    etiqueta: 'Conceptualización',
    placeholder: 'Construcción de conceptos, teoremas o síntesis visual…',
  },
  {
    clave: 'aplicacion',
    etiqueta: 'Aplicación',
    placeholder: 'Ejercicios prácticos, resolución de casos o reto aplicado…',
  },
];

/**
 * Crea una semana microcurricular vacía siguiendo el esquema ERCA oficial (RF-09).
 */
export function crearSemanaErcaVacia(
  numero: number,
  planificacionId: string,
  inicio = '2026-09-07',
  fin = '2026-09-11',
): SemanaPlanificacion {
  return {
    id: `sem-${numero}-${Date.now()}`,
    planificacionId,
    numero,
    inicio,
    fin,
    contenido: {
      destrezas: '',
      experiencia: '',
      reflexion: '',
      conceptualizacion: '',
      aplicacion: '',
      recursos: '',
      indicadoresEvaluacion: '',
      estrategiasDua: '',
    },
    version: 1,
  };
}

/**
 * Cuenta cuántas de las 4 fases ERCA (Experiencia, Reflexión, Conceptualización, Aplicación) tienen contenido.
 */
export function contarFasesErcaCompletas(semana: SemanaPlanificacion): number {
  const contenido = semana.contenido;
  let completas = 0;
  for (const fase of FASES_ERCA) {
    if (String(contenido?.[fase.clave] ?? '').trim().length > 0) {
      completas += 1;
    }
  }
  return completas;
}

/**
 * Valida coherencia de fechas en cada semana ERCA registrada.
 */
export function validarSemanasErca(
  semanas: ReadonlyArray<SemanaPlanificacion>,
): string | null {
  for (const sem of semanas) {
    if (!sem.inicio || !sem.fin) {
      return `Indica las fechas de inicio y fin de la Semana ${sem.numero}.`;
    }
    if (sem.fin < sem.inicio) {
      return `En la Semana ${sem.numero}, la fecha de fin no puede ser anterior al inicio.`;
    }
  }
  return null;
}

/**
 * Tabla semanal interactiva de destrezas, actividades ERCA, recursos e indicadores (Parte 2 de RF-09).
 */
export function TablaSemanasErca({
  semanas,
  planificacionId,
  soloLectura = false,
  camposObservados,
  campoEnfocado = null,
  alCambiarSemanas,
}: Readonly<PropiedadesTablaSemanasErca>) {
  const claseCampoSemanal = (claveCampo: string) => {
    const enfocado = campoEnfocado === claveCampo;
    const observado = Boolean(camposObservados?.has(claveCampo));
    if (enfocado) {
      return 'border-rose-500 ring-2 ring-rose-300 bg-rose-50/40';
    }
    if (observado) {
      return 'border-amber-400 bg-amber-50/40';
    }
    return 'border-slate-200 bg-white';
  };

  const renderBadgeObservado = (claveCampo: string) => {
    const observado = Boolean(camposObservados?.has(claveCampo));
    if (!observado && campoEnfocado !== claveCampo) {
      return null;
    }
    return (
      <span
        data-testid={`badge-observado-${claveCampo}`}
        className="ml-2 inline-block px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold"
      >
        Observado
      </span>
    );
  };
  const agregarSemana = () => {
    const siguienteNumero =
      semanas.length > 0
        ? Math.max(...semanas.map((s) => s.numero)) + 1
        : 1;
    alCambiarSemanas([
      ...semanas,
      crearSemanaErcaVacia(siguienteNumero, planificacionId),
    ]);
  };

  const eliminarSemana = (numero: number) => {
    const restantes = semanas
      .filter((s) => s.numero !== numero)
      .map((s, indice) => ({ ...s, numero: indice + 1 }));
    alCambiarSemanas(restantes);
  };

  const actualizarFecha = (
    numero: number,
    campo: 'inicio' | 'fin',
    valor: string,
  ) => {
    alCambiarSemanas(
      semanas.map((s) => (s.numero === numero ? { ...s, [campo]: valor } : s)),
    );
  };

  const actualizarContenido = (
    numero: number,
    campo: keyof ContenidoSemanaErca,
    valor: string,
  ) => {
    alCambiarSemanas(
      semanas.map((s) =>
        s.numero === numero
          ? {
              ...s,
              contenido: {
                ...s.contenido,
                [campo]: valor,
              },
            }
          : s,
      ),
    );
  };

  return (
    <section
      data-testid="tabla-semanas-erca"
      aria-label="Tabla semanal con actividades ERCA"
      className="space-y-4 pt-3 border-t border-slate-100"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarRange
            className="w-4 h-4 text-accent-dark"
            aria-hidden="true"
          />
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-accent-dark">
              3. Matriz semanal con actividades ERCA ({semanas.length}{' '}
              {semanas.length === 1 ? 'semana' : 'semanas'})
            </h4>
            <p className="text-xs text-slate-500">
              Planifica por semana las destrezas, las 4 fases ERCA, recursos e
              indicadores de evaluación.
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="btn-agregar-semana-erca"
          disabled={soloLectura}
          onClick={agregarSemana}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface hover:bg-slate-200/70 disabled:opacity-50 border border-slate-200 text-xs font-semibold text-primary transition-colors motion-reduce:transition-none cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Agregar semana
        </button>
      </div>

      {semanas.length === 0 ? (
        <div className="rounded-xl bg-surface border border-dashed border-slate-300 p-5 text-center text-xs sm:text-sm text-slate-500">
          No hay semanas agregadas todavía. Pulsa «Agregar semana» para
          iniciar la matriz ERCA.
        </div>
      ) : (
        <div className="space-y-4">
          {semanas.map((semana) => {
            const fasesCompletas = contarFasesErcaCompletas(semana);
            return (
              <article
                key={semana.id}
                data-testid={`semana-erca-${semana.numero}`}
                className="rounded-2xl bg-surface/70 border border-slate-200/80 p-4 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold text-primary">
                      Semana {semana.numero}
                    </span>
                    <span
                      data-testid={`progreso-erca-semana-${semana.numero}`}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        fasesCompletas === 4
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-accent-light text-accent-dark border-amber-200'
                      }`}
                    >
                      {fasesCompletas}/4 fases ERCA
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                      Inicio
                      <input
                        type="date"
                        disabled={soloLectura}
                        data-testid={`input-semana-${semana.numero}-inicio`}
                        value={semana.inicio}
                        onChange={(e) =>
                          actualizarFecha(
                            semana.numero,
                            'inicio',
                            e.target.value,
                          )
                        }
                        className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs text-primary"
                      />
                    </label>
                    <label className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                      Fin
                      <input
                        type="date"
                        disabled={soloLectura}
                        data-testid={`input-semana-${semana.numero}-fin`}
                        value={semana.fin}
                        onChange={(e) =>
                          actualizarFecha(semana.numero, 'fin', e.target.value)
                        }
                        className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs text-primary"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={soloLectura}
                      data-testid={`btn-eliminar-semana-${semana.numero}`}
                      aria-label={`Eliminar semana ${semana.numero}`}
                      onClick={() => eliminarSemana(semana.numero)}
                      className="inline-flex items-center justify-center p-1.5 rounded-lg text-rose-700 hover:bg-rose-100 disabled:opacity-40 transition-colors motion-reduce:transition-none cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                  <span>
                    Destrezas con criterio de desempeño
                    {renderBadgeObservado(`semana_${semana.numero}.destrezas`)}
                  </span>
                  <textarea
                    rows={2}
                    disabled={soloLectura}
                    data-testid={`textarea-semana-${semana.numero}-destrezas`}
                    placeholder="Código y descripción de destrezas de la semana…"
                    value={semana.contenido?.destrezas ?? ''}
                    onChange={(e) =>
                      actualizarContenido(
                        semana.numero,
                        'destrezas',
                        e.target.value,
                      )
                    }
                    className={`px-3 py-2 rounded-xl border text-xs sm:text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent ${claseCampoSemanal(`semana_${semana.numero}.destrezas`)}`}
                  />
                </label>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {FASES_ERCA.map((fase) => {
                    const claveCampo = `semana_${semana.numero}.${fase.clave}`;
                    return (
                      <label
                        key={fase.clave}
                        className="flex flex-col gap-1 text-xs font-semibold text-slate-700"
                      >
                        <span>
                          {fase.etiqueta}
                          {renderBadgeObservado(claveCampo)}
                        </span>
                        <textarea
                          rows={2}
                          disabled={soloLectura}
                          data-testid={`textarea-semana-${semana.numero}-${fase.clave}`}
                          placeholder={fase.placeholder}
                          value={String(semana.contenido?.[fase.clave] ?? '')}
                          onChange={(e) =>
                            actualizarContenido(
                              semana.numero,
                              fase.clave,
                              e.target.value,
                            )
                          }
                          className={`px-3 py-2 rounded-xl border text-xs sm:text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent ${claseCampoSemanal(claveCampo)}`}
                        />
                      </label>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                    <span>
                      Recursos didácticos
                      {renderBadgeObservado(`semana_${semana.numero}.recursos`)}
                    </span>
                    <input
                      type="text"
                      disabled={soloLectura}
                      data-testid={`input-semana-${semana.numero}-recursos`}
                      placeholder="Texto escolar, simulador, material concreto…"
                      value={semana.contenido?.recursos ?? ''}
                      onChange={(e) =>
                        actualizarContenido(
                          semana.numero,
                          'recursos',
                          e.target.value,
                        )
                      }
                      className={`px-3 py-2 rounded-xl border text-xs sm:text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent ${claseCampoSemanal(`semana_${semana.numero}.recursos`)}`}
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                    <span>
                      Indicadores de evaluación
                      {renderBadgeObservado(
                        `semana_${semana.numero}.indicadoresEvaluacion`,
                      )}
                    </span>
                    <input
                      type="text"
                      disabled={soloLectura}
                      data-testid={`input-semana-${semana.numero}-indicadores`}
                      placeholder="Criterios e indicadores de logro esperados…"
                      value={semana.contenido?.indicadoresEvaluacion ?? ''}
                      onChange={(e) =>
                        actualizarContenido(
                          semana.numero,
                          'indicadoresEvaluacion',
                          e.target.value,
                        )
                      }
                      className={`px-3 py-2 rounded-xl border text-xs sm:text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent ${claseCampoSemanal(`semana_${semana.numero}.indicadoresEvaluacion`)}`}
                    />
                  </label>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
