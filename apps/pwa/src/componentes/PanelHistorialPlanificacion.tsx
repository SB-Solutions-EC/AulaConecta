import { useMemo, useState } from 'react';
import { History, RefreshCw } from 'lucide-react';
import type { EventoHistorialPlanificacion } from '../api/planificacionesApi';

export interface CambioCampoHistorial {
  campo: string;
  anterior: string;
  nuevo: string;
}

export interface MetadatoAccionHistorial {
  etiqueta: string;
  claseBadge: string;
}

export interface PropiedadesPanelHistorialPlanificacion {
  versionActual: number;
  eventos: ReadonlyArray<EventoHistorialPlanificacion>;
  cargando?: boolean;
  alActualizar?: () => void;
}

const ETIQUETAS_CLAVES: Record<string, string> = {
  estado: 'Estado',
  version: 'Versión',
  titulo: 'Título',
  unidad: 'Unidad',
  objetivoAprendizaje: 'Objetivo de aprendizaje',
  ejesTransversales: 'Ejes transversales',
  estandarAprendizaje: 'Estándar de aprendizaje',
  adaptacionesDua: 'Adaptaciones DUA',
};

function formatearValorSimple(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') {
    return '—';
  }
  if (typeof valor === 'object') {
    return JSON.stringify(valor);
  }
  return String(valor);
}

function aplanarInstantanea(
  registro: Record<string, unknown> | null,
): Record<string, unknown> {
  if (!registro) {
    return {};
  }
  const resultado: Record<string, unknown> = { ...registro };
  const documento = registro.documento;
  if (documento && typeof documento === 'object' && !Array.isArray(documento)) {
    delete resultado.documento;
    for (const [clave, valor] of Object.entries(
      documento as Record<string, unknown>,
    )) {
      resultado[clave] = valor;
    }
  }
  return resultado;
}

/**
 * Extrae las diferencias `Anterior → Nuevo` entre snapshots de un evento de auditoría de planificación.
 */
export function extraerResumenCambiosPlanificacion(
  evento: EventoHistorialPlanificacion,
): CambioCampoHistorial[] {
  const prev = aplanarInstantanea(evento.valorAnterior);
  const next = aplanarInstantanea(evento.valorNuevo);
  const claves = Array.from(new Set([...Object.keys(prev), ...Object.keys(next)]));
  const cambios: CambioCampoHistorial[] = [];

  for (const clave of claves) {
    const valPrev = formatearValorSimple(prev[clave]);
    const valNext = formatearValorSimple(next[clave]);
    if (valPrev !== valNext) {
      cambios.push({
        campo: ETIQUETAS_CLAVES[clave] ?? clave,
        anterior: valPrev,
        nuevo: valNext,
      });
    }
  }

  return cambios;
}

/**
 * Devuelve etiqueta legible y estilo para cada acción de auditoría (RF-14, RNF-09).
 */
export function formatearAccionHistorial(
  accion: string,
): MetadatoAccionHistorial {
  switch (accion) {
    case 'CREATE':
      return {
        etiqueta: 'Creación',
        claseBadge: 'bg-sky-100 text-sky-800 border-sky-200',
      };
    case 'APROBACION':
      return {
        etiqueta: 'Aprobación oficial',
        claseBadge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      };
    case 'CAMBIO_APROBADA':
      return {
        etiqueta: 'Edición posterior a aprobación',
        claseBadge: 'bg-amber-100 text-amber-800 border-amber-200',
      };
    case 'DELETE_LOGICAL':
      return {
        etiqueta: 'Baja lógica',
        claseBadge: 'bg-rose-100 text-rose-800 border-rose-200',
      };
    default:
      return {
        etiqueta: 'Actualización',
        claseBadge: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}

/**
 * Panel cronológico inalterable del historial y versionado de documento único de la planificación (RF-14, RNF-09).
 */
export function PanelHistorialPlanificacion({
  versionActual,
  eventos,
  cargando = false,
  alActualizar,
}: Readonly<PropiedadesPanelHistorialPlanificacion>) {
  const [filtroAccion, setFiltroAccion] = useState<string>('TODAS');

  const eventosFiltrados = useMemo(() => {
    const ordenados = [...eventos].sort((a, b) =>
      b.ocurridoEn.localeCompare(a.ocurridoEn),
    );
    if (filtroAccion === 'TODAS') {
      return ordenados;
    }
    return ordenados.filter((e) => e.accion === filtroAccion);
  }, [eventos, filtroAccion]);

  return (
    <section
      data-testid="panel-historial-planificacion"
      aria-label="Historial inalterable de cambios de la planificación"
      className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <History className="w-5 h-5 text-accent-dark" aria-hidden="true" />
          <div>
            <h3 className="font-display text-lg font-bold text-primary">
              Historial inalterable y documento único (RF-14, RNF-09)
            </h3>
            <p className="text-xs text-slate-500">
              Versión vigente del documento único: <strong>v{versionActual}</strong> ·{' '}
              Bitácora de quién modificó cada elemento y qué cambió.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar historial por tipo de acción"
            data-testid="select-filtro-historial-plan"
            value={filtroAccion}
            onChange={(e) => setFiltroAccion(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-surface text-xs font-semibold text-primary focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="TODAS">Todas las acciones</option>
            <option value="CREATE">Creación</option>
            <option value="UPDATE">Actualización</option>
            <option value="APROBACION">Aprobación oficial</option>
            <option value="CAMBIO_APROBADA">Edición post-aprobación</option>
          </select>

          {alActualizar && (
            <button
              type="button"
              disabled={cargando}
              data-testid="btn-actualizar-historial-plan"
              onClick={alActualizar}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface hover:bg-slate-200/70 disabled:opacity-50 border border-slate-200 text-xs font-semibold text-primary cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${cargando ? 'animate-spin motion-reduce:animate-none' : ''}`}
                aria-hidden="true"
              />
              Actualizar historial
            </button>
          )}
        </div>
      </div>

      {eventosFiltrados.length === 0 ? (
        <p
          data-testid="sin-eventos-historial-plan"
          className="text-xs sm:text-sm text-slate-500 py-3"
        >
          No existen eventos registrados en la bitácora para el filtro
          seleccionado.
        </p>
      ) : (
        <ol
          data-testid="lista-eventos-historial-plan"
          className="space-y-3"
        >
          {eventosFiltrados.map((evento) => {
            const meta = formatearAccionHistorial(evento.accion);
            const cambios = extraerResumenCambiosPlanificacion(evento);
            return (
              <li
                key={evento.id}
                className="rounded-xl bg-surface p-4 border border-slate-200/70 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-semibold border ${meta.claseBadge}`}
                    >
                      {meta.etiqueta}
                    </span>
                    <span className="font-semibold text-primary">
                      {evento.nombreUsuario || evento.usuarioId}
                    </span>
                  </div>
                  <time className="font-mono text-slate-500">
                    {evento.ocurridoEn.replace('T', ' ').slice(0, 19)}
                  </time>
                </div>

                {cambios.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {cambios.map((cambio) => (
                      <span
                        key={`${evento.id}-${cambio.campo}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs text-slate-700"
                      >
                        <strong className="text-primary">
                          {cambio.campo}:
                        </strong>
                        <span className="line-through text-slate-400">
                          {cambio.anterior}
                        </span>
                        <span aria-hidden="true">→</span>
                        <span className="font-semibold text-emerald-700">
                          {cambio.nuevo}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
