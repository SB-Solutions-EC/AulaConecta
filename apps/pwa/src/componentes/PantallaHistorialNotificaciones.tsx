import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  ExternalLink,
  Filter,
  Info,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { ErrorHttpApi, type CodigoRol } from '../api/clienteHttp';
import {
  esEnlaceWaMeSeguro,
  resumirHistorialNotificaciones,
  servicioHistorialNotificacionesApi,
  type CanalNotificacion,
  type EstadoNotificacion,
  type MotivoNotificacion,
  type NotificacionHistorial,
  type ServicioHistorialNotificacionesApi,
} from '../api/historialNotificacionesApi';

export interface PropiedadesPantallaHistorialNotificaciones {
  rolActivo?: CodigoRol;
  notificacionesIniciales?: ReadonlyArray<NotificacionHistorial>;
  omitirCargaRemota?: boolean;
  servicioHistorial?: Pick<
    ServicioHistorialNotificacionesApi,
    'listarNotificaciones' | 'marcarEnviadaManual'
  >;
}

const NOTIFICACIONES_DEMO: ReadonlyArray<NotificacionHistorial> = [
  {
    id: 'notif-demo-1',
    contactoId: 'cont-demo-1',
    plantillaId: 'pl-2',
    canal: 'WHATSAPP_ASISTIDO',
    motivo: 'PROMEDIO_BAJO',
    claveAntiduplicado: 'demo-1:promedio-bajo:2026-t1',
    estado: 'PREPARADA',
    enlaceWaMe:
      'https://wa.me/593000000101?text=Hola%20Diego%2C%20revisa%20AulaConecta.',
    intentos: 0,
    creadaEn: '2026-12-28T13:15:00Z',
    enviadaEn: null,
    version: 1,
    nombreRepresentante: 'Diego Inventado',
    nombreEstudiante: 'Camila Inventado',
  },
  {
    id: 'notif-demo-2',
    contactoId: 'cont-demo-2',
    plantillaId: 'pl-3',
    canal: 'PUSH',
    motivo: 'FALTA_SIN_JUSTIFICAR',
    claveAntiduplicado: 'demo-2:falta-sin-justificar:2026-12-27',
    estado: 'ENTREGADA',
    intentos: 1,
    creadaEn: '2026-12-27T11:30:00Z',
    enviadaEn: '2026-12-27T11:30:04Z',
    version: 2,
    nombreRepresentante: 'Elena Ficticia',
    nombreEstudiante: 'Daniel Inventado',
  },
  {
    id: 'notif-demo-3',
    contactoId: 'cont-demo-3',
    plantillaId: 'pl-1',
    canal: 'WHATSAPP_API',
    motivo: 'CONFIRMACION_AUTORIZACION',
    claveAntiduplicado: 'demo-3:confirmacion:2026-12-20',
    estado: 'SIN_AUTORIZACION',
    intentos: 0,
    motivoFallo: 'El representante se dio de baja',
    creadaEn: '2026-12-20T09:00:00Z',
    enviadaEn: null,
    version: 1,
    nombreRepresentante: 'Carlos Ficticio',
    nombreEstudiante: 'Sofía Inventada',
  },
];

const ETIQUETA_CANAL: Record<CanalNotificacion, string> = {
  PUSH: 'Web Push',
  WHATSAPP_ASISTIDO: 'WhatsApp asistido',
  WHATSAPP_API: 'WhatsApp automático',
};

const ETIQUETA_MOTIVO: Record<MotivoNotificacion, string> = {
  CONFIRMACION_AUTORIZACION: 'Confirmación de autorización',
  PROMEDIO_BAJO: 'Promedio bajo',
  TAREA_BAJA: 'Tarea con nota baja',
  FALTA_SIN_JUSTIFICAR: 'Falta sin justificar',
};

const ETIQUETA_ESTADO: Record<EstadoNotificacion, string> = {
  EN_COLA: 'En cola',
  ENVIANDO: 'Enviando',
  ENVIADA: 'Enviada',
  ENTREGADA: 'Entregada',
  FALLIDA: 'Fallida',
  PREPARADA: 'Preparada',
  ENVIADA_MANUAL: 'Enviada manualmente',
  POR_REVISAR: 'Por revisar',
  SIN_AUTORIZACION: 'Sin autorización',
};

const CLASE_ESTADO: Record<EstadoNotificacion, string> = {
  EN_COLA: 'bg-sky-100 text-sky-800 border-sky-200',
  ENVIANDO: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  ENVIADA: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  ENTREGADA: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  ENVIADA_MANUAL: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  PREPARADA: 'bg-amber-100 text-amber-800 border-amber-200',
  FALLIDA: 'bg-rose-100 text-rose-800 border-rose-200',
  POR_REVISAR: 'bg-rose-100 text-rose-800 border-rose-200',
  SIN_AUTORIZACION: 'bg-slate-200 text-slate-700 border-slate-300',
};

function formatearFechaHora(iso?: string | null): string {
  if (!iso) {
    return '—';
  }
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) {
    return iso;
  }
  return fecha.toLocaleString('es-EC', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function esErrorDePermiso(error: unknown): error is ErrorHttpApi {
  return (
    error instanceof ErrorHttpApi &&
    (error.estado === 401 || error.estado === 403)
  );
}

function extraerMensajeError(error: unknown, respaldo: string): string {
  if (error instanceof ErrorHttpApi) {
    if (error.estado === 409) {
      return 'Esta notificación fue actualizada por otro usuario. Actualiza el historial e intenta nuevamente.';
    }
    return error.message || respaldo;
  }
  return respaldo;
}

/**
 * Pantalla del historial de avisos y notificaciones enviados por Web Push y WhatsApp.
 */
export function PantallaHistorialNotificaciones({
  rolActivo = 'DOCENTE',
  notificacionesIniciales = NOTIFICACIONES_DEMO,
  omitirCargaRemota = false,
  servicioHistorial = servicioHistorialNotificacionesApi,
}: Readonly<PropiedadesPantallaHistorialNotificaciones> = {}) {
  const [notificaciones, setNotificaciones] = useState<
    ReadonlyArray<NotificacionHistorial>
  >(omitirCargaRemota ? notificacionesIniciales : []);
  const [cargando, setCargando] = useState<boolean>(false);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);
  const [modoDemo, setModoDemo] = useState<boolean>(omitirCargaRemota);
  const [mensajeError, setMensajeError] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  const [busqueda, setBusqueda] = useState<string>('');
  const [canalFiltro, setCanalFiltro] = useState<'TODOS' | CanalNotificacion>(
    'TODOS',
  );
  const [motivoFiltro, setMotivoFiltro] = useState<
    'TODOS' | MotivoNotificacion
  >('TODOS');
  const [estadoFiltro, setEstadoFiltro] = useState<
    'TODOS' | EstadoNotificacion
  >('TODOS');

  const puedeConfirmarEnvio =
    rolActivo === 'ADMIN' || rolActivo === 'DOCENTE';

  const cargarHistorial = useCallback(async () => {
    if (omitirCargaRemota) {
      return;
    }
    setCargando(true);
    setMensajeError(null);
    try {
      const lista = await servicioHistorial.listarNotificaciones();
      if (Array.isArray(lista)) {
        setNotificaciones(lista);
        setModoDemo(false);
      } else {
        setNotificaciones(notificacionesIniciales);
        setModoDemo(true);
      }
    } catch (error) {
      if (esErrorDePermiso(error)) {
        setMensajeError(
          extraerMensajeError(
            error,
            'No tienes permisos para consultar este historial.',
          ),
        );
      } else {
        setNotificaciones(notificacionesIniciales);
        setModoDemo(true);
      }
    } finally {
      setCargando(false);
    }
  }, [omitirCargaRemota, servicioHistorial, notificacionesIniciales]);

  useEffect(() => {
    cargarHistorial().catch(() => undefined);
  }, [cargarHistorial]);

  const resumen = useMemo(
    () => resumirHistorialNotificaciones(notificaciones),
    [notificaciones],
  );

  const notificacionesFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return [...notificaciones]
      .filter((item) => {
        if (canalFiltro !== 'TODOS' && item.canal !== canalFiltro) {
          return false;
        }
        if (motivoFiltro !== 'TODOS' && item.motivo !== motivoFiltro) {
          return false;
        }
        if (estadoFiltro !== 'TODOS' && item.estado !== estadoFiltro) {
          return false;
        }
        if (!q) {
          return true;
        }
        const textoMotivo = ETIQUETA_MOTIVO[item.motivo].toLowerCase();
        return (
          (item.nombreEstudiante ?? '').toLowerCase().includes(q) ||
          (item.nombreRepresentante ?? '').toLowerCase().includes(q) ||
          textoMotivo.includes(q) ||
          item.contactoId.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.creadaEn.localeCompare(a.creadaEn));
  }, [notificaciones, busqueda, canalFiltro, motivoFiltro, estadoFiltro]);

  const manejarConfirmarManual = async (item: NotificacionHistorial) => {
    setMensajeError(null);
    setMensajeExito(null);
    setProcesandoId(item.id);
    try {
      const ahora = new Date().toISOString();
      const actualizada = modoDemo
        ? {
            ...item,
            estado: 'ENVIADA_MANUAL' as const,
            enviadaEn: ahora,
            version: item.version + 1,
          }
        : await servicioHistorial.marcarEnviadaManual(item.id, item.version);

      setNotificaciones((prev) =>
        prev.map((n) => (n.id === item.id ? actualizada : n)),
      );
      setMensajeExito(
        'Envío manual registrado correctamente en el historial.',
      );
    } catch (error) {
      setMensajeError(
        extraerMensajeError(
          error,
          'No se pudo confirmar el envío manual del aviso.',
        ),
      );
    } finally {
      setProcesandoId(null);
    }
  };

  return (
    <div
      data-testid="pantalla-historial-notificaciones"
      className="space-y-6 motion-reduce:transition-none"
    >
      {/* Cabecera */}
      <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-accent-light text-accent-dark">
            <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            Seguimiento de entregas
          </span>
          <h2 className="font-display text-2xl font-bold text-primary">
            Historial de avisos y notificaciones
          </h2>
          <p className="text-sm text-slate-600 max-w-3xl">
            Consulta el estado de cada aviso emitido por Web Push o WhatsApp,
            filtra por motivo o canal y confirma los envíos asistidos.
          </p>
        </div>

        <button
          type="button"
          data-testid="btn-actualizar-historial-notif"
          disabled={cargando}
          onClick={() => {
            cargarHistorial().catch(() => undefined);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-surface hover:bg-slate-100 text-primary text-sm font-semibold transition-colors cursor-pointer shrink-0 disabled:opacity-60"
        >
          <RefreshCw
            className={`w-4 h-4 ${cargando ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Actualizar
        </button>
      </section>

      {modoDemo && (
        <div
          role="status"
          data-testid="aviso-modo-demo-notificaciones"
          className="bg-accent-light/70 border border-amber-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-xs sm:text-sm text-primary"
        >
          <Info className="w-4 h-4 text-accent-dark shrink-0" aria-hidden="true" />
          <span>
            Datos de ejemplo: no hay conexión con el servicio de notificaciones.
          </span>
        </div>
      )}

      {mensajeError && (
        <div
          role="alert"
          data-testid="error-historial-notificaciones"
          className="bg-rose-50 border border-rose-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-sm text-rose-800"
        >
          <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{mensajeError}</span>
        </div>
      )}

      {mensajeExito && (
        <div
          role="status"
          data-testid="exito-historial-notificaciones"
          className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-sm text-emerald-800"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{mensajeExito}</span>
        </div>
      )}

      {/* KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <article
          data-testid="kpi-notif-total"
          className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80"
        >
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Total de avisos
          </p>
          <p className="mt-2 font-display text-3xl font-bold text-primary">
            {resumen.total}
          </p>
        </article>

        <article
          data-testid="kpi-notif-enviadas"
          className="bg-white rounded-2xl p-5 shadow-sm border border-emerald-200/80"
        >
          <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wider">
            Enviadas o entregadas
          </p>
          <p className="mt-2 font-display text-3xl font-bold text-emerald-700">
            {resumen.entregadasOEnviadas}
          </p>
        </article>

        <article
          data-testid="kpi-notif-preparadas"
          className="bg-white rounded-2xl p-5 shadow-sm border border-amber-200/80"
        >
          <p className="text-xs font-semibold text-amber-700 uppercase tracking-wider">
            Pendientes de envío
          </p>
          <p className="mt-2 font-display text-3xl font-bold text-amber-700">
            {resumen.preparadas}
          </p>
        </article>

        <article
          data-testid="kpi-notif-incidencias"
          className="bg-white rounded-2xl p-5 shadow-sm border border-rose-200/80"
        >
          <p className="text-xs font-semibold text-rose-700 uppercase tracking-wider">
            Con incidencia
          </p>
          <p className="mt-2 font-display text-3xl font-bold text-rose-700">
            {resumen.conIncidencia}
          </p>
        </article>
      </section>

      {/* Filtros y lista */}
      <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 mr-1">
            <Filter className="w-3.5 h-3.5 text-accent-dark" aria-hidden="true" />
            Filtros
          </span>

          <div className="relative flex-1 min-w-[200px]">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Buscar notificaciones"
              data-testid="input-buscar-notificaciones"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por estudiante, representante o motivo…"
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-surface text-xs text-primary focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <select
            aria-label="Filtrar por canal"
            data-testid="filtro-canal-notificaciones"
            value={canalFiltro}
            onChange={(e) =>
              setCanalFiltro(e.target.value as 'TODOS' | CanalNotificacion)
            }
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-surface text-xs font-semibold text-primary focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="TODOS">Todos los canales</option>
            <option value="PUSH">Web Push</option>
            <option value="WHATSAPP_ASISTIDO">WhatsApp asistido</option>
            <option value="WHATSAPP_API">WhatsApp automático</option>
          </select>

          <select
            aria-label="Filtrar por motivo"
            data-testid="filtro-motivo-notificaciones"
            value={motivoFiltro}
            onChange={(e) =>
              setMotivoFiltro(e.target.value as 'TODOS' | MotivoNotificacion)
            }
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-surface text-xs font-semibold text-primary focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="TODOS">Todos los motivos</option>
            <option value="CONFIRMACION_AUTORIZACION">Confirmación</option>
            <option value="PROMEDIO_BAJO">Promedio bajo</option>
            <option value="TAREA_BAJA">Tarea con nota baja</option>
            <option value="FALTA_SIN_JUSTIFICAR">Falta sin justificar</option>
          </select>

          <select
            aria-label="Filtrar por estado"
            data-testid="filtro-estado-notificaciones"
            value={estadoFiltro}
            onChange={(e) =>
              setEstadoFiltro(e.target.value as 'TODOS' | EstadoNotificacion)
            }
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-surface text-xs font-semibold text-primary focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="TODOS">Todos los estados</option>
            <option value="PREPARADA">Preparada</option>
            <option value="EN_COLA">En cola</option>
            <option value="ENVIADA">Enviada</option>
            <option value="ENTREGADA">Entregada</option>
            <option value="ENVIADA_MANUAL">Enviada manualmente</option>
            <option value="FALLIDA">Fallida</option>
            <option value="POR_REVISAR">Por revisar</option>
            <option value="SIN_AUTORIZACION">Sin autorización</option>
          </select>
        </div>

        <ul
          data-testid="lista-historial-notificaciones"
          className="space-y-3"
        >
          {notificacionesFiltradas.length === 0 ? (
            <li className="text-sm text-slate-500 py-8 text-center rounded-xl bg-surface border border-dashed border-slate-200">
              No hay notificaciones que coincidan con los filtros seleccionados.
            </li>
          ) : (
            notificacionesFiltradas.map((item) => {
              const enlaceSeguro = esEnlaceWaMeSeguro(item.enlaceWaMe);
              const mostrarAccionesManuales =
                puedeConfirmarEnvio &&
                item.canal === 'WHATSAPP_ASISTIDO' &&
                item.estado === 'PREPARADA';

              return (
                <li
                  key={item.id}
                  data-testid={`tarjeta-notificacion-${item.id}`}
                  data-estado={item.estado}
                  className="rounded-2xl bg-surface border border-slate-200/80 p-4 space-y-3"
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${CLASE_ESTADO[item.estado]}`}
                        >
                          {ETIQUETA_ESTADO[item.estado]}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white border border-slate-200 text-slate-700">
                          {ETIQUETA_CANAL[item.canal]}
                        </span>
                        <span className="text-xs font-bold text-primary">
                          {ETIQUETA_MOTIVO[item.motivo]}
                        </span>
                      </div>

                      <p className="text-sm font-semibold text-primary">
                        {item.nombreEstudiante || 'Estudiante'}
                        <span className="font-normal text-slate-500">
                          {' '}
                          · Destinatario:{' '}
                          {item.nombreRepresentante || item.contactoId}
                        </span>
                      </p>

                      {item.motivoFallo && (
                        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                          <AlertTriangle
                            className="w-3.5 h-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          {item.motivoFallo}
                        </p>
                      )}
                    </div>

                    <div className="text-xs text-slate-600 space-y-1 md:text-right shrink-0">
                      <p className="inline-flex md:justify-end items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        Creada:{' '}
                        <span className="font-semibold text-slate-700">
                          {formatearFechaHora(item.creadaEn)}
                        </span>
                      </p>
                      <p>
                        Enviada:{' '}
                        <span className="font-semibold text-slate-700">
                          {formatearFechaHora(item.enviadaEn)}
                        </span>{' '}
                        · Intentos:{' '}
                        <span className="font-mono font-semibold text-slate-700">
                          {item.intentos}
                        </span>
                      </p>
                    </div>
                  </div>

                  {mostrarAccionesManuales && (
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200/70">
                      {enlaceSeguro && item.enlaceWaMe && (
                        <a
                          href={item.enlaceWaMe}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid={`link-wame-${item.id}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-700 text-xs font-semibold transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          Abrir WhatsApp
                        </a>
                      )}
                      <button
                        type="button"
                        data-testid={`btn-confirmar-manual-${item.id}`}
                        disabled={procesandoId === item.id}
                        onClick={() => {
                          manejarConfirmarManual(item).catch(() => undefined);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary hover:bg-primary-dark disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        {procesandoId === item.id
                          ? 'Registrando…'
                          : 'Confirmar envío manual'}
                      </button>
                    </div>
                  )}
                </li>
              );
            })
          )}
        </ul>
      </section>
    </div>
  );
}
