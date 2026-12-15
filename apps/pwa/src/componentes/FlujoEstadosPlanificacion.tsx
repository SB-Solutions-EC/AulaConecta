import { useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  MessageSquareWarning,
  Send,
  XCircle,
} from 'lucide-react';
import type { CodigoRol } from '../api/clienteHttp';
import type {
  DatosInformativosPlanificacion,
  EstadoPlanificacion,
  Planificacion,
  SemanaPlanificacion,
} from '../api/planificacionesApi';
import {
  contarFasesErcaCompletas,
  validarSemanasErca,
} from './TablaSemanasErca';

export interface TransicionEstadoPlanificacion {
  destino: EstadoPlanificacion;
  etiqueta: string;
  descripcionConfirmacion: string;
  claseBoton: string;
}

export interface PropiedadesFlujoEstadosPlanificacion {
  planificacion: Planificacion;
  rolActivo: CodigoRol;
  procesando?: boolean;
  alSolicitarCambioEstado: (destino: EstadoPlanificacion) => Promise<void>;
}

const PASOS_FLUJO: ReadonlyArray<{
  estado: EstadoPlanificacion;
  etiqueta: string;
}> = [
  { estado: 'BORRADOR', etiqueta: 'Borrador' },
  { estado: 'EN_REVISION', etiqueta: 'En revisión' },
  { estado: 'CON_OBSERVACIONES', etiqueta: 'Con observaciones' },
  { estado: 'APROBADA', etiqueta: 'Aprobada' },
];

/**
 * Devuelve las transiciones válidas según la máquina de estados oficial (RF-10, RF-11, RF-12) y el rol activo.
 */
export function obtenerTransicionesPermitidas(
  estado: EstadoPlanificacion,
  rol: CodigoRol,
): TransicionEstadoPlanificacion[] {
  if (rol === 'DOCENTE') {
    if (estado === 'BORRADOR') {
      return [
        {
          destino: 'EN_REVISION',
          etiqueta: 'Enviar a revisión',
          descripcionConfirmacion:
            'Al enviar a revisión del Vicerrectorado, la planificación pasará a modo lectura hasta su respuesta.',
          claseBoton: 'bg-accent hover:bg-accent-dark text-white',
        },
      ];
    }
    if (estado === 'CON_OBSERVACIONES') {
      return [
        {
          destino: 'EN_REVISION',
          etiqueta: 'Reenviar a revisión',
          descripcionConfirmacion:
            'Confirmas que corregiste las observaciones y reenvías la planificación al Vicerrectorado.',
          claseBoton: 'bg-accent hover:bg-accent-dark text-white',
        },
      ];
    }
    return [];
  }

  if (rol === 'ADMIN' && estado === 'EN_REVISION') {
    return [
      {
        destino: 'APROBADA',
        etiqueta: 'Aprobar planificación',
        descripcionConfirmacion:
          'Al aprobarla, la planificación quedará oficializada e inmutable.',
        claseBoton: 'bg-emerald-600 hover:bg-emerald-700 text-white',
      },
      {
        destino: 'CON_OBSERVACIONES',
        etiqueta: 'Devolver con observaciones',
        descripcionConfirmacion:
          'La planificación volverá al docente para corregir observaciones puntuales.',
        claseBoton: 'bg-amber-600 hover:bg-amber-700 text-white',
      },
    ];
  }

  return [];
}

/**
 * Comprueba requisitos mínimos antes de enviar una planificación a revisión (RF-11).
 */
export function validarListaParaRevision(
  titulo: string,
  datosInformativos: Pick<
    DatosInformativosPlanificacion,
    'objetivoAprendizaje' | 'ejesTransversales' | 'estandarAprendizaje'
  >,
  semanas: ReadonlyArray<SemanaPlanificacion>,
): string | null {
  if (titulo.trim().length < 5) {
    return 'Completa un título válido (mín. 5 caracteres) antes de enviar a revisión.';
  }
  if (
    !datosInformativos.objetivoAprendizaje.trim() ||
    !datosInformativos.ejesTransversales.trim() ||
    !datosInformativos.estandarAprendizaje.trim()
  ) {
    return 'Completa objetivo, ejes transversales y estándar antes de enviar a revisión.';
  }
  if (semanas.length === 0) {
    return 'Agrega al menos una semana ERCA antes de enviar la planificación a revisión.';
  }
  const errorFechas = validarSemanasErca(semanas);
  if (errorFechas) {
    return errorFechas;
  }
  const tieneActividadErca = semanas.some(
    (sem) => contarFasesErcaCompletas(sem) > 0,
  );
  if (!tieneActividadErca) {
    return 'Registra al menos una actividad en las fases ERCA antes de enviar a revisión.';
  }
  return null;
}

function iconoPaso(estado: EstadoPlanificacion) {
  switch (estado) {
    case 'EN_REVISION':
      return <Clock className="w-3.5 h-3.5" aria-hidden="true" />;
    case 'CON_OBSERVACIONES':
      return (
        <MessageSquareWarning className="w-3.5 h-3.5" aria-hidden="true" />
      );
    case 'APROBADA':
      return <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />;
    default:
      return <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />;
  }
}

/**
 * Panel de flujo de estados y acciones de transición con confirmación inline (RF-10, RF-11).
 */
export function FlujoEstadosPlanificacion({
  planificacion,
  rolActivo,
  procesando = false,
  alSolicitarCambioEstado,
}: Readonly<PropiedadesFlujoEstadosPlanificacion>) {
  const [transicionPendiente, setTransicionPendiente] =
    useState<TransicionEstadoPlanificacion | null>(null);

  const transiciones = obtenerTransicionesPermitidas(
    planificacion.estado,
    rolActivo,
  );

  const confirmar = async () => {
    if (!transicionPendiente) {
      return;
    }
    const destino = transicionPendiente.destino;
    setTransicionPendiente(null);
    await alSolicitarCambioEstado(destino);
  };

  return (
    <section
      data-testid="flujo-estados-planificacion"
      aria-label="Flujo de estados de la planificación"
      className="rounded-2xl bg-surface/80 border border-slate-200/80 p-4 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-primary">
            Ciclo de estados (RF-10, RF-11)
          </h4>
          {(planificacion.enviadaEn || planificacion.revisadaEn) && (
            <p className="text-[11px] text-slate-500 mt-0.5">
              {planificacion.enviadaEn
                ? `Enviada: ${planificacion.enviadaEn.slice(0, 10)}`
                : ''}
              {planificacion.enviadaEn && planificacion.revisadaEn ? ' · ' : ''}
              {planificacion.revisadaEn
                ? `Revisada: ${planificacion.revisadaEn.slice(0, 10)}`
                : ''}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {transiciones.map((t) => (
            <button
              key={t.destino}
              type="button"
              disabled={procesando}
              data-testid={`btn-transicion-${t.destino}`}
              onClick={() => setTransicionPendiente(t)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold disabled:opacity-50 transition-colors motion-reduce:transition-none cursor-pointer ${t.claseBoton}`}
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              {t.etiqueta}
            </button>
          ))}
        </div>
      </div>

      {/* Línea de estados */}
      <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {PASOS_FLUJO.map((paso) => {
          const activo = paso.estado === planificacion.estado;
          return (
            <li
              key={paso.estado}
              data-testid={`paso-estado-${paso.estado}`}
              aria-current={activo ? 'step' : undefined}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold ${
                activo
                  ? 'bg-primary text-white border-primary shadow-sm'
                  : 'bg-white text-slate-500 border-slate-200'
              }`}
            >
              {iconoPaso(paso.estado)}
              <span>{paso.etiqueta}</span>
            </li>
          );
        })}
      </ol>

      {transicionPendiente && (
        <div
          role="alertdialog"
          aria-label="Confirmar cambio de estado"
          data-testid="confirmacion-cambio-estado"
          className="rounded-xl bg-white border border-accent/40 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-primary">
              ¿Confirmas «{transicionPendiente.etiqueta}»?
            </p>
            <p className="text-xs text-slate-600">
              {transicionPendiente.descripcionConfirmacion}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="btn-cancelar-cambio-estado"
              onClick={() => setTransicionPendiente(null)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-surface hover:bg-slate-200/70 text-xs font-semibold text-slate-700 border border-slate-200 cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
              Cancelar
            </button>
            <button
              type="button"
              disabled={procesando}
              data-testid="btn-confirmar-cambio-estado"
              onClick={() => {
                confirmar().catch(() => undefined);
              }}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Confirmar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
