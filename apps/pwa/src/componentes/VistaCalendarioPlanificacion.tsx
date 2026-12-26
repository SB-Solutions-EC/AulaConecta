import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Filter,
  List,
  X,
} from 'lucide-react';
import type {
  EstadoPlanificacion,
  Planificacion,
} from '../api/planificacionesApi';
import type { ActividadCalendarioEstudiante } from '../api/tableroEstudianteApi';
import {
  ETIQUETAS_DIA_SEMANA_CORTA,
  construirEventosDesdeActividadesEstudiante,
  construirEventosDesdePlanificaciones,
  construirGrillaMensual,
  desplazarMes,
  filtrarEventosCalendario,
  formatearNombreMes,
  obtenerMesInicial,
  type EventoCalendarioPlanificacion,
  type TipoEventoCalendario,
} from '../utilidades/calendarioPlanificacion';

export interface PropiedadesVistaCalendarioPlanificacion {
  modo: 'docente' | 'estudiante';
  planificaciones?: ReadonlyArray<Planificacion>;
  actividadesEstudiante?: ReadonlyArray<ActividadCalendarioEstudiante>;
  titulo?: string;
  subtitulo?: string;
  vistaInicial?: 'agenda' | 'mensual';
}

const ETIQUETA_TIPO: Record<TipoEventoCalendario, string> = {
  PLANIFICACION: 'Planificación',
  TAREA: 'Tarea',
  PRUEBA: 'Prueba',
  PROYECTO: 'Proyecto',
};

const CLASE_TIPO: Record<TipoEventoCalendario, string> = {
  PLANIFICACION: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  TAREA: 'bg-sky-100 text-sky-800 border-sky-200',
  PRUEBA: 'bg-rose-100 text-rose-800 border-rose-200',
  PROYECTO: 'bg-accent-light text-accent-dark border-amber-200',
};

const ETIQUETA_ESTADO: Record<EstadoPlanificacion, string> = {
  BORRADOR: 'Borrador',
  EN_REVISION: 'En revisión',
  CON_OBSERVACIONES: 'Con observaciones',
  APROBADA: 'Aprobada',
};

const CLASE_ESTADO: Record<EstadoPlanificacion, string> = {
  BORRADOR: 'bg-slate-100 text-slate-700',
  EN_REVISION: 'bg-amber-100 text-amber-800',
  CON_OBSERVACIONES: 'bg-rose-100 text-rose-800',
  APROBADA: 'bg-emerald-100 text-emerald-800',
};

function formatearRangoFechas(inicio: string, fin: string): string {
  if (!fin || fin === inicio) {
    return inicio;
  }
  return `${inicio} al ${fin}`;
}

const PLANIFICACIONES_VACIAS: ReadonlyArray<Planificacion> = [];
const ACTIVIDADES_VACIAS: ReadonlyArray<ActividadCalendarioEstudiante> = [];

/**
 * Vista de calendario en formato agenda y mensual para docente (semanas planificadas)
 * y estudiante/representante (actividades próximas).
 */
export function VistaCalendarioPlanificacion({
  modo,
  planificaciones = PLANIFICACIONES_VACIAS,
  actividadesEstudiante = ACTIVIDADES_VACIAS,
  titulo,
  subtitulo,
  vistaInicial = 'agenda',
}: Readonly<PropiedadesVistaCalendarioPlanificacion>) {
  const [vista, setVista] = useState<'agenda' | 'mensual'>(vistaInicial);
  const [soloAprobadas, setSoloAprobadas] = useState<boolean>(true);
  const [materiaFiltro, setMateriaFiltro] = useState<string>('TODAS');
  const [tipoFiltro, setTipoFiltro] = useState<'TODOS' | TipoEventoCalendario>(
    'TODOS',
  );
  const [eventoSeleccionadoId, setEventoSeleccionadoId] = useState<
    string | null
  >(null);

  const eventosBase = useMemo(() => {
    if (modo === 'docente') {
      return construirEventosDesdePlanificaciones(planificaciones, {
        soloAprobadas,
      });
    }
    return construirEventosDesdeActividadesEstudiante(actividadesEstudiante);
  }, [modo, planificaciones, soloAprobadas, actividadesEstudiante]);

  const materiasDisponibles = useMemo(() => {
    const conjunto = new Set<string>();
    for (const ev of eventosBase) {
      if (ev.materia) {
        conjunto.add(ev.materia);
      }
    }
    return Array.from(conjunto).sort((a, b) => a.localeCompare(b));
  }, [eventosBase]);

  const eventosFiltrados = useMemo(
    () =>
      filtrarEventosCalendario(eventosBase, {
        materia: materiaFiltro,
        tipo: tipoFiltro,
      }),
    [eventosBase, materiaFiltro, tipoFiltro],
  );

  const [mesActivo, setMesActivo] = useState<string>(() =>
    obtenerMesInicial(eventosBase),
  );

  const claveMesSugerido = useMemo(
    () => obtenerMesInicial(eventosFiltrados),
    [eventosFiltrados],
  );

  const hayEventosEnMes = useMemo(
    () => eventosFiltrados.some((ev) => ev.fechaInicio.startsWith(mesActivo)),
    [eventosFiltrados, mesActivo],
  );

  const [mesAnteriorSugerido, setMesAnteriorSugerido] =
    useState<string>(claveMesSugerido);

  useEffect(() => {
    if (claveMesSugerido !== mesAnteriorSugerido) {
      setMesAnteriorSugerido(claveMesSugerido);
      if (!hayEventosEnMes && eventosFiltrados.length > 0) {
        setMesActivo(claveMesSugerido);
      }
    }
  }, [
    claveMesSugerido,
    mesAnteriorSugerido,
    hayEventosEnMes,
    eventosFiltrados.length,
  ]);

  const grillaMensual = useMemo(
    () => construirGrillaMensual(mesActivo, eventosFiltrados),
    [mesActivo, eventosFiltrados],
  );

  const eventoSeleccionado: EventoCalendarioPlanificacion | null = useMemo(
    () => eventosFiltrados.find((ev) => ev.id === eventoSeleccionadoId) ?? null,
    [eventosFiltrados, eventoSeleccionadoId],
  );

  const tituloVisible =
    titulo ??
    (modo === 'docente'
      ? 'Calendario de planificación'
      : 'Calendario de actividades próximas');
  const subtituloVisible =
    subtitulo ??
    (modo === 'docente'
      ? 'Consulta las semanas aprobadas organizadas por fecha y materia.'
      : 'Revisa tus tareas, pruebas y proyectos ordenados por fecha de entrega.');

  const mensajeVacio =
    modo === 'docente'
      ? soloAprobadas
        ? 'No hay planificaciones aprobadas con fechas en el calendario.'
        : 'No hay planificaciones con fechas para los filtros seleccionados.'
      : 'No hay entregas ni actividades registradas en el calendario.';

  return (
    <div
      data-testid="vista-calendario-planificacion"
      className="space-y-4 motion-reduce:transition-none"
    >
      {/* Encabezado y selector Agenda / Mensual */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-accent-dark shrink-0" aria-hidden="true" />
            <h3 className="font-display text-lg font-bold text-primary">
              {tituloVisible}
            </h3>
          </div>
          <p className="text-xs text-slate-600">{subtituloVisible}</p>
        </div>

        <div
          role="group"
          aria-label="Modo de vista del calendario"
          className="inline-flex rounded-xl bg-surface p-1 border border-slate-200 self-start shrink-0"
        >
          <button
            type="button"
            data-testid="btn-vista-agenda"
            aria-pressed={vista === 'agenda'}
            onClick={() => setVista('agenda')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              vista === 'agenda'
                ? 'bg-primary text-white shadow-sm'
                : 'text-slate-600 hover:text-primary'
            }`}
          >
            <List className="w-3.5 h-3.5" aria-hidden="true" />
            Agenda
          </button>
          <button
            type="button"
            data-testid="btn-vista-mensual"
            aria-pressed={vista === 'mensual'}
            onClick={() => setVista('mensual')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              vista === 'mensual'
                ? 'bg-primary text-white shadow-sm'
                : 'text-slate-600 hover:text-primary'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
            Mensual
          </button>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl bg-surface p-3 border border-slate-200/80">
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 mr-1">
          <Filter className="w-3.5 h-3.5 text-accent-dark" aria-hidden="true" />
          Filtros
        </span>

        <select
          aria-label="Filtrar calendario por materia"
          data-testid="filtro-materia-calendario"
          value={materiaFiltro}
          onChange={(e) => setMateriaFiltro(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-primary focus:outline-none focus:ring-2 focus:ring-accent"
        >
          <option value="TODAS">Todas las materias</option>
          {materiasDisponibles.map((materia) => (
            <option key={materia} value={materia}>
              {materia}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar calendario por tipo"
          data-testid="filtro-tipo-calendario"
          value={tipoFiltro}
          onChange={(e) =>
            setTipoFiltro(e.target.value as 'TODOS' | TipoEventoCalendario)
          }
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-primary focus:outline-none focus:ring-2 focus:ring-accent"
        >
          <option value="TODOS">Todos los tipos</option>
          {modo === 'docente' ? (
            <option value="PLANIFICACION">Planificación</option>
          ) : (
            <>
              <option value="TAREA">Tarea</option>
              <option value="PRUEBA">Prueba</option>
              <option value="PROYECTO">Proyecto</option>
            </>
          )}
        </select>

        {modo === 'docente' && (
          <label className="inline-flex items-center gap-2 ml-auto text-xs font-semibold text-primary cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="toggle-solo-aprobadas-calendario"
              checked={soloAprobadas}
              onChange={(e) => setSoloAprobadas(e.target.checked)}
              className="rounded border-slate-300 text-accent focus:ring-accent"
            />
            Solo aprobadas
          </label>
        )}
      </div>

      {/* Contenido Agenda o Mensual */}
      {vista === 'agenda' ? (
        <div data-testid="calendario-vista-agenda">
          {eventosFiltrados.length === 0 ? (
            <p
              data-testid="calendario-sin-eventos"
              className="text-sm text-slate-500 py-6 text-center rounded-xl bg-surface border border-dashed border-slate-200"
            >
              {mensajeVacio}
            </p>
          ) : (
            <ul className="space-y-2.5">
              {eventosFiltrados.map((evento) => {
                const seleccionado = evento.id === eventoSeleccionado?.id;
                return (
                  <li key={evento.id}>
                    <button
                      type="button"
                      data-testid={`evento-agenda-${evento.id}`}
                      onClick={() => setEventoSeleccionadoId(evento.id)}
                      className={`w-full text-left rounded-xl p-3.5 border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                        seleccionado
                          ? 'bg-accent-light/50 border-accent ring-1 ring-accent'
                          : 'bg-surface border-slate-200/70 hover:border-slate-300'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${CLASE_TIPO[evento.tipo]}`}
                          >
                            {ETIQUETA_TIPO[evento.tipo]}
                          </span>
                          <span className="text-xs font-semibold text-slate-600 truncate">
                            {evento.materia}
                          </span>
                          {evento.estadoPlanificacion && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${CLASE_ESTADO[evento.estadoPlanificacion]}`}
                            >
                              {ETIQUETA_ESTADO[evento.estadoPlanificacion]}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-primary">
                          {evento.titulo}
                        </p>
                        {evento.resumen && (
                          <p className="text-xs text-slate-600 line-clamp-2">
                            {evento.resumen}
                          </p>
                        )}
                      </div>

                      <div className="text-right shrink-0 space-y-1">
                        <span className="block text-xs font-mono font-semibold text-slate-600">
                          {formatearRangoFechas(
                            evento.fechaInicio,
                            evento.fechaFin,
                          )}
                        </span>
                        {evento.curso && (
                          <span className="block text-[11px] text-slate-500">
                            {evento.curso}
                          </span>
                        )}
                        {evento.entregada && (
                          <span className="inline-block text-[11px] font-semibold text-emerald-700">
                            Entregada
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        <div data-testid="calendario-vista-mensual" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              data-testid="btn-mes-anterior"
              aria-label="Mes anterior"
              onClick={() => setMesActivo((prev) => desplazarMes(prev, -1))}
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-surface text-primary cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <h4
              data-testid="titulo-mes-calendario"
              className="font-display text-base font-bold text-primary"
            >
              {formatearNombreMes(mesActivo)}
            </h4>
            <button
              type="button"
              data-testid="btn-mes-siguiente"
              aria-label="Mes siguiente"
              onClick={() => setMesActivo((prev) => desplazarMes(prev, 1))}
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-surface text-primary cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {ETIQUETAS_DIA_SEMANA_CORTA.map((dia) => (
              <div
                key={dia}
                className="py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500"
              >
                {dia}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {grillaMensual.map((celda) => (
              <div
                key={celda.fechaIso}
                data-testid={`dia-calendario-${celda.fechaIso}`}
                className={`min-h-[82px] rounded-xl border p-1.5 flex flex-col gap-1 ${
                  celda.enMesActual
                    ? 'bg-white border-slate-200/80'
                    : 'bg-surface/60 border-slate-100 text-slate-400'
                }`}
              >
                <span
                  className={`text-[11px] font-bold ${
                    celda.enMesActual ? 'text-primary' : 'text-slate-400'
                  }`}
                >
                  {celda.numeroDia}
                </span>
                <div className="flex flex-col gap-1">
                  {celda.eventos.slice(0, 2).map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      title={ev.titulo}
                      onClick={() => setEventoSeleccionadoId(ev.id)}
                      className={`w-full text-left truncate px-1.5 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer ${CLASE_TIPO[ev.tipo]}`}
                    >
                      {ev.titulo}
                    </button>
                  ))}
                  {celda.eventos.length > 2 && (
                    <span className="text-[10px] font-semibold text-slate-500 px-1">
                      +{celda.eventos.length - 2} más
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {eventosFiltrados.length === 0 && (
            <p
              data-testid="calendario-sin-eventos"
              className="text-xs text-slate-500 text-center pt-1"
            >
              {mensajeVacio}
            </p>
          )}
        </div>
      )}

      {/* Panel de detalle del evento seleccionado */}
      {eventoSeleccionado && (
        <aside
          data-testid="detalle-evento-calendario"
          aria-label="Detalle del evento seleccionado"
          className="rounded-2xl bg-white border border-accent/40 p-4 shadow-sm space-y-2.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${CLASE_TIPO[eventoSeleccionado.tipo]}`}
                >
                  {ETIQUETA_TIPO[eventoSeleccionado.tipo]}
                </span>
                <span className="text-xs font-semibold text-slate-600">
                  {eventoSeleccionado.materia}
                </span>
                {eventoSeleccionado.curso && (
                  <span className="text-xs text-slate-500">
                    · {eventoSeleccionado.curso}
                  </span>
                )}
              </div>
              <h4 className="font-display text-base font-bold text-primary">
                {eventoSeleccionado.titulo}
              </h4>
              <p className="text-xs font-mono text-slate-600">
                {formatearRangoFechas(
                  eventoSeleccionado.fechaInicio,
                  eventoSeleccionado.fechaFin,
                )}
              </p>
            </div>
            <button
              type="button"
              aria-label="Cerrar detalle"
              data-testid="btn-cerrar-detalle-calendario"
              onClick={() => setEventoSeleccionadoId(null)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-surface hover:text-primary cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {(eventoSeleccionado.resumen ||
            eventoSeleccionado.aplicacion ||
            eventoSeleccionado.recursos ||
            eventoSeleccionado.indicadoresEvaluacion) && (
            <dl className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
              {eventoSeleccionado.resumen && (
                <div>
                  <dt className="font-bold text-primary">Destrezas / Objetivo</dt>
                  <dd className="text-slate-600 mt-0.5">
                    {eventoSeleccionado.resumen}
                  </dd>
                </div>
              )}
              {eventoSeleccionado.aplicacion && (
                <div>
                  <dt className="font-bold text-primary">Aplicación</dt>
                  <dd className="text-slate-600 mt-0.5">
                    {eventoSeleccionado.aplicacion}
                  </dd>
                </div>
              )}
              {eventoSeleccionado.recursos && (
                <div>
                  <dt className="font-bold text-primary">Recursos</dt>
                  <dd className="text-slate-600 mt-0.5">
                    {eventoSeleccionado.recursos}
                  </dd>
                </div>
              )}
              {eventoSeleccionado.indicadoresEvaluacion && (
                <div>
                  <dt className="font-bold text-primary">
                    Indicadores de evaluación
                  </dt>
                  <dd className="text-slate-600 mt-0.5">
                    {eventoSeleccionado.indicadoresEvaluacion}
                  </dd>
                </div>
              )}
            </dl>
          )}
        </aside>
      )}
    </div>
  );
}
