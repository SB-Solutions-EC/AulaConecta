import { useState } from 'react';
import { CloudOff, RefreshCw, Trash2, WifiOff, X } from 'lucide-react';
import type {
  CambioEnCola,
  EntidadSincronizable,
  EstadoCambioLocal,
  TipoOperacionOffline,
} from '../offline/colaCambios';

export interface PropiedadesIndicadorConexionCola {
  enLinea: boolean;
  cambiosPendientes?: ReadonlyArray<CambioEnCola>;
  alDescartarCambio?: (operationId: string) => void;
}

const ETIQUETA_ENTIDAD: Record<EntidadSincronizable, string> = {
  asistencia: 'Asistencia',
  calificacion: 'Calificación',
  planificacion: 'Planificación',
  tarea: 'Tarea',
  entrega: 'Entrega',
  comportamiento: 'Comportamiento',
};

const ETIQUETA_OPERACION: Record<TipoOperacionOffline, string> = {
  CREATE: 'Registro nuevo',
  UPDATE: 'Actualización',
  DELETE_LOGICAL: 'Eliminación',
};

const ETIQUETA_ESTADO: Record<EstadoCambioLocal, string> = {
  PENDIENTE: 'Pendiente',
  CONFLICTO: 'Conflicto',
  ERROR: 'Reintento pendiente',
};

const CLASE_ESTADO: Record<EstadoCambioLocal, string> = {
  PENDIENTE: 'bg-amber-100 text-amber-800 border-amber-200',
  CONFLICTO: 'bg-rose-100 text-rose-800 border-rose-200',
  ERROR: 'bg-orange-100 text-orange-800 border-orange-200',
};

const VACIOS: ReadonlyArray<CambioEnCola> = [];

/**
 * Indicador de conectividad y contador interactivo de cambios pendientes guardados localmente.
 */
export function IndicadorConexionCola({
  enLinea,
  cambiosPendientes = VACIOS,
  alDescartarCambio,
}: Readonly<PropiedadesIndicadorConexionCola>) {
  const [panelAbierto, setPanelAbierto] = useState<boolean>(false);
  const cantidad = cambiosPendientes.length;

  return (
    <div className="relative flex items-center gap-2">
      {!enLinea ? (
        <span
          data-testid="indicador-red"
          className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800"
        >
          <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
          Sin conexión
        </span>
      ) : (
        <span data-testid="indicador-red" className="sr-only">
          En línea
        </span>
      )}

      {cantidad > 0 && (
        <button
          type="button"
          data-testid="contador-cola-offline"
          aria-expanded={panelAbierto}
          onClick={() => setPanelAbierto((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-light px-3 py-1 text-xs font-semibold text-primary hover:bg-amber-100 transition-colors cursor-pointer"
        >
          {enLinea ? (
            <RefreshCw className="h-3.5 w-3.5 text-accent-dark" aria-hidden="true" />
          ) : (
            <CloudOff className="h-3.5 w-3.5 text-accent-dark" aria-hidden="true" />
          )}
          <span>
            {cantidad} {cantidad === 1 ? 'cambio pendiente' : 'cambios pendientes'}
          </span>
        </button>
      )}

      {panelAbierto && cantidad > 0 && (
        <aside
          data-testid="panel-cola-cambios"
          aria-label="Cola local de cambios pendientes"
          className="fixed right-4 top-16 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-4 shadow-lg space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-primary">
                Cola local de cambios
              </h3>
              <p className="text-[11px] text-slate-500">
                {enLinea
                  ? 'Hay operaciones guardadas listas para sincronizar.'
                  : 'Se enviarán automáticamente cuando regrese la conexión.'}
              </p>
            </div>
            <button
              type="button"
              aria-label="Cerrar cola de cambios"
              onClick={() => setPanelAbierto(false)}
              className="rounded-lg p-1 text-slate-500 hover:bg-surface hover:text-primary cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <ul className="max-h-64 space-y-2 overflow-y-auto">
            {cambiosPendientes.map((cambio) => (
              <li
                key={cambio.operationId}
                data-testid={`item-cola-${cambio.operationId}`}
                className="flex items-start justify-between gap-2 rounded-xl border border-slate-200/80 bg-surface p-2.5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${CLASE_ESTADO[cambio.estado]}`}
                    >
                      {ETIQUETA_ESTADO[cambio.estado]}
                    </span>
                    <span className="text-xs font-semibold text-primary">
                      {ETIQUETA_ENTIDAD[cambio.entity]}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    {ETIQUETA_OPERACION[cambio.operation]}
                  </p>
                  {cambio.ultimoError && (
                    <p className="text-[11px] font-medium text-rose-700">
                      {cambio.ultimoError}
                    </p>
                  )}
                </div>

                {alDescartarCambio && (
                  <button
                    type="button"
                    data-testid={`btn-descartar-cambio-${cambio.operationId}`}
                    aria-label={`Descartar cambio de ${ETIQUETA_ENTIDAD[cambio.entity]}`}
                    onClick={() => alDescartarCambio(cambio.operationId)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </aside>
      )}
    </div>
  );
}
