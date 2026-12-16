import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Crosshair,
  MessageSquarePlus,
  MessageSquareWarning,
} from 'lucide-react';
import type { CodigoRol } from '../api/clienteHttp';
import type {
  ObservacionPlanificacion,
  Planificacion,
  SemanaPlanificacion,
} from '../api/planificacionesApi';

export interface OpcionCampoObservable {
  clave: string;
  etiqueta: string;
}

export interface PropiedadesBandejaRevisionPlanificaciones {
  rolActivo: CodigoRol;
  planificaciones: ReadonlyArray<Planificacion>;
  planSeleccionado: Planificacion | null;
  semanasActivas: ReadonlyArray<SemanaPlanificacion>;
  campoEnfocado: string | null;
  procesando?: boolean;
  alSeleccionarPlan: (plan: Planificacion) => void;
  alEnfocarCampo: (campo: string | null) => void;
  alCrearObservacion: (campo: string, texto: string) => Promise<void>;
  alAlternarResolucionObservacion?: (observacionId: string) => void;
}

const ETIQUETAS_INFORMATIVOS: Record<string, string> = {
  titulo: 'Título de la unidad didáctica',
  objetivoAprendizaje: 'Objetivo de aprendizaje',
  ejesTransversales: 'Ejes transversales',
  estandarAprendizaje: 'Estándar de aprendizaje',
  adaptacionesDua: 'Adaptaciones curriculares / DUA',
};

const ETIQUETAS_CAMPOS_SEMANA: Record<string, string> = {
  destrezas: 'Destrezas con criterio de desempeño',
  experiencia: 'Experiencia concreta',
  reflexion: 'Reflexión',
  conceptualizacion: 'Conceptualización',
  aplicacion: 'Aplicación',
  recursos: 'Recursos didácticos',
  indicadoresEvaluacion: 'Indicadores de evaluación',
};

/**
 * Construye la lista de campos observables (datos informativos y celdas ERCA semanales).
 */
export function construirOpcionesCamposObservables(
  semanas: ReadonlyArray<SemanaPlanificacion>,
): OpcionCampoObservable[] {
  const opciones: OpcionCampoObservable[] = Object.entries(
    ETIQUETAS_INFORMATIVOS,
  ).map(([clave, etiqueta]) => ({
    clave,
    etiqueta: `Datos informativos · ${etiqueta}`,
  }));

  for (const semana of semanas) {
    for (const [subcampo, etiqueta] of Object.entries(
      ETIQUETAS_CAMPOS_SEMANA,
    )) {
      opciones.push({
        clave: `semana_${semana.numero}.${subcampo}`,
        etiqueta: `Semana ${semana.numero} · ${etiqueta}`,
      });
    }
  }

  return opciones;
}

/**
 * Traduce la clave técnica de un campo observado (ej. `semana_1.conceptualizacion`) a etiqueta legible.
 */
export function obtenerEtiquetaCampoObservable(campo: string): string {
  if (ETIQUETAS_INFORMATIVOS[campo]) {
    return ETIQUETAS_INFORMATIVOS[campo];
  }
  const coincidencia = /^semana_(\d+)\.(.+)$/.exec(campo);
  if (coincidencia) {
    const numSemana = coincidencia[1];
    const subcampo = coincidencia[2];
    const etiqueta = ETIQUETAS_CAMPOS_SEMANA[subcampo] ?? subcampo;
    return `Semana ${numSemana} · ${etiqueta}`;
  }
  return campo;
}

/**
 * Devuelve el conjunto de claves de campo que tienen observaciones pendientes de resolución.
 */
export function extraerCamposConObservacionesPendientes(
  observaciones: ReadonlyArray<ObservacionPlanificacion> = [],
): Set<string> {
  const conjunto = new Set<string>();
  for (const obs of observaciones) {
    if (!obs.resuelta && obs.campo.trim()) {
      conjunto.add(obs.campo.trim());
    }
  }
  return conjunto;
}

/**
 * Bandeja de revisión del Administrador y panel de observaciones por campo con resaltado interactivo (RF-12, RF-13).
 */
export function BandejaRevisionPlanificaciones({
  rolActivo,
  planificaciones,
  planSeleccionado,
  semanasActivas,
  campoEnfocado,
  procesando = false,
  alSeleccionarPlan,
  alEnfocarCampo,
  alCrearObservacion,
  alAlternarResolucionObservacion,
}: Readonly<PropiedadesBandejaRevisionPlanificaciones>) {
  const opcionesCampos = construirOpcionesCamposObservables(semanasActivas);
  const [campoSeleccionado, setCampoSeleccionado] = useState<string>(
    opcionesCampos[1]?.clave ?? 'objetivoAprendizaje',
  );
  const [textoObservacion, setTextoObservacion] = useState<string>('');
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  const pendientesRevision = planificaciones.filter(
    (p) => p.estado === 'EN_REVISION',
  );
  const observacionesPlan = planSeleccionado?.observaciones ?? [];
  const esAdmin = rolActivo === 'ADMIN';

  const manejarEnviarObservacion = async (evento: FormEvent) => {
    evento.preventDefault();
    setErrorLocal(null);
    if (!planSeleccionado) {
      setErrorLocal('Selecciona primero una planificación para observar.');
      return;
    }
    if (textoObservacion.trim().length < 5) {
      setErrorLocal('Escribe una observación clara de al menos 5 caracteres.');
      return;
    }

    await alCrearObservacion(campoSeleccionado, textoObservacion.trim());
    alEnfocarCampo(campoSeleccionado);
    setTextoObservacion('');
  };

  if (!esAdmin && observacionesPlan.length === 0) {
    return null;
  }

  return (
    <section
      data-testid="bandeja-revision-planificaciones"
      aria-label="Bandeja de revisión y observaciones por campo"
      className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardList
            className="w-5 h-5 text-accent-dark"
            aria-hidden="true"
          />
          <div>
            <h3 className="font-display text-lg font-bold text-primary">
              Bandeja de revisión y observaciones por campo (RF-12, RF-13)
            </h3>
            <p className="text-xs text-slate-500">
              {esAdmin
                ? 'Revisa planificaciones enviadas y señala observaciones puntuales sobre cada campo.'
                : 'Haz clic en «Resaltar campo» para ubicar cada observación en tu planificación.'}
            </p>
          </div>
        </div>
      </div>

      {esAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Cola de planificaciones EN_REVISION */}
          <div
            data-testid="cola-revision-admin"
            className="lg:col-span-5 rounded-xl bg-surface p-4 border border-slate-200/80 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-primary">
                Pendientes de revisión ({pendientesRevision.length})
              </h4>
            </div>

            {pendientesRevision.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No hay planificaciones pendientes en estado «En revisión».
              </p>
            ) : (
              <ul className="space-y-2">
                {pendientesRevision.map((plan) => {
                  const activa = plan.id === planSeleccionado?.id;
                  return (
                    <li key={plan.id}>
                      <button
                        type="button"
                        data-testid={`item-cola-revision-${plan.id}`}
                        onClick={() => alSeleccionarPlan(plan)}
                        className={`w-full text-left rounded-xl p-3 border transition-colors motion-reduce:transition-none cursor-pointer space-y-1 ${
                          activa
                            ? 'bg-accent-light/70 border-accent'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-primary">
                            Unidad {plan.unidad}
                          </span>
                          <span className="text-slate-500">
                            {plan.datosInformativos.cursoNombre || 'Curso'}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm font-semibold text-primary">
                          {plan.titulo}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {plan.datosInformativos.docenteNombre || 'Docente'} ·{' '}
                          {plan.datosInformativos.materiaNombre || 'Materia'}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Formulario de nueva observación por campo */}
          <form
            onSubmit={(e) => {
              manejarEnviarObservacion(e).catch(() => undefined);
            }}
            className="lg:col-span-7 rounded-xl bg-surface p-4 border border-slate-200/80 space-y-3"
          >
            <h4 className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
              <MessageSquarePlus
                className="w-3.5 h-3.5 text-accent-dark"
                aria-hidden="true"
              />
              Registrar observación sobre campo específico
            </h4>

            {errorLocal && (
              <p role="alert" className="text-xs font-medium text-rose-700">
                {errorLocal}
              </p>
            )}

            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              Campo observado
              <select
                data-testid="select-campo-observacion"
                value={campoSeleccionado}
                onChange={(e) => setCampoSeleccionado(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
              >
                {opcionesCampos.map((op) => (
                  <option key={op.clave} value={op.clave}>
                    {op.etiqueta}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              Detalle de la observación
              <textarea
                rows={2}
                data-testid="textarea-texto-observacion"
                placeholder="Indica qué debe ajustarse en este campo o semana…"
                value={textoObservacion}
                onChange={(e) => setTextoObservacion(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </label>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={procesando || !planSeleccionado}
                data-testid="btn-registrar-observacion"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark disabled:opacity-50 text-white text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer"
              >
                <MessageSquareWarning className="w-3.5 h-3.5" aria-hidden="true" />
                Agregar observación
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Listado de observaciones del documento activo */}
      {observacionesPlan.length > 0 && (
        <div data-testid="lista-observaciones-campo" className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-800">
                Observaciones registradas ({observacionesPlan.length})
              </h4>
              <span
                data-testid="resumen-observaciones-pendientes"
                className="px-2 py-0.5 rounded-full bg-surface border border-slate-200 text-[11px] font-semibold text-primary"
              >
                {observacionesPlan.filter((o) => !o.resuelta).length} pendientes ·{' '}
                {observacionesPlan.filter((o) => o.resuelta).length} resueltas
              </span>
            </div>
            {campoEnfocado && (
              <button
                type="button"
                onClick={() => alEnfocarCampo(null)}
                className="text-xs font-semibold text-slate-500 hover:text-primary cursor-pointer"
              >
                Quitar resaltado
              </button>
            )}
          </div>

          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {observacionesPlan.map((obs) => {
              const enfocado = campoEnfocado === obs.campo;
              return (
                <li
                  key={obs.id}
                  className={`rounded-xl p-3.5 border flex items-start justify-between gap-3 ${
                    obs.resuelta
                      ? 'bg-emerald-50/70 border-emerald-200'
                      : enfocado
                        ? 'bg-amber-100/70 border-amber-400'
                        : 'bg-amber-50/60 border-amber-200'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full bg-white border border-amber-300 text-[11px] font-bold text-primary">
                        {obtenerEtiquetaCampoObservable(obs.campo)}
                      </span>
                      {obs.resuelta && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2
                            className="w-3 h-3"
                            aria-hidden="true"
                          />
                          Resuelta
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-800">
                      {obs.texto}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-testid={`btn-enfocar-campo-${obs.campo}`}
                      onClick={() => alEnfocarCampo(enfocado ? null : obs.campo)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-accent-light border border-slate-200 text-[11px] font-semibold text-primary cursor-pointer"
                    >
                      <Crosshair className="w-3 h-3" aria-hidden="true" />
                      {enfocado ? 'Enfocado' : 'Resaltar campo'}
                    </button>

                    {alAlternarResolucionObservacion && (
                      <button
                        type="button"
                        data-testid={`btn-resolver-observacion-${obs.id}`}
                        onClick={() => alAlternarResolucionObservacion(obs.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 border border-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        <CheckCircle2
                          className="w-3 h-3 text-emerald-600"
                          aria-hidden="true"
                        />
                        {obs.resuelta ? 'Reabrir' : 'Marcar resuelta'}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
