import type {
  EstadoPlanificacion,
  Planificacion,
} from '../api/planificacionesApi';
import type { ActividadCalendarioEstudiante } from '../api/tableroEstudianteApi';

export type TipoEventoCalendario =
  | 'PLANIFICACION'
  | 'TAREA'
  | 'PRUEBA'
  | 'PROYECTO';

export interface EventoCalendarioPlanificacion {
  id: string;
  tipo: TipoEventoCalendario;
  titulo: string;
  materia: string;
  curso?: string;
  fechaInicio: string;
  fechaFin: string;
  unidad?: number;
  semanaNumero?: number;
  trimestre?: 1 | 2 | 3;
  resumen?: string;
  aplicacion?: string;
  indicadoresEvaluacion?: string;
  recursos?: string;
  estadoPlanificacion?: EstadoPlanificacion;
  entregada?: boolean;
}

export interface DiaCalendarioMes {
  fechaIso: string;
  numeroDia: number;
  enMesActual: boolean;
  eventos: EventoCalendarioPlanificacion[];
}

export interface FiltrosCalendarioPlanificacion {
  materia?: string;
  tipo?: 'TODOS' | TipoEventoCalendario;
}

export interface OpcionesEventosPlanificacion {
  soloAprobadas?: boolean;
}

const NOMBRES_MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export const ETIQUETAS_DIA_SEMANA_CORTA = [
  'Lun',
  'Mar',
  'Mié',
  'Jue',
  'Vie',
  'Sáb',
  'Dom',
] as const;

function padDos(valor: number): string {
  return String(valor).padStart(2, '0');
}

function formatearFechaIsoLocal(fecha: Date): string {
  return `${fecha.getFullYear()}-${padDos(fecha.getMonth() + 1)}-${padDos(fecha.getDate())}`;
}

function normalizarFechaIso(valor?: string): string {
  const texto = valor?.trim() ?? '';
  if (/^\d{4}-\d{2}-\d{2}/.test(texto)) {
    return texto.slice(0, 10);
  }
  return texto;
}

/**
 * Transforma planificaciones curriculares en eventos del calendario.
 * Por defecto solo incluye planificaciones en estado APROBADA.
 */
export function construirEventosDesdePlanificaciones(
  planificaciones: ReadonlyArray<Planificacion>,
  opciones?: OpcionesEventosPlanificacion,
): EventoCalendarioPlanificacion[] {
  const soloAprobadas = opciones?.soloAprobadas ?? true;
  const eventos: EventoCalendarioPlanificacion[] = [];

  for (const plan of planificaciones) {
    if (soloAprobadas && plan.estado !== 'APROBADA') {
      continue;
    }

    const materia =
      typeof plan.datosInformativos.materiaNombre === 'string' &&
      plan.datosInformativos.materiaNombre.trim()
        ? plan.datosInformativos.materiaNombre.trim()
        : 'Sin materia';
    const curso =
      typeof plan.datosInformativos.cursoNombre === 'string'
        ? plan.datosInformativos.cursoNombre.trim()
        : '';
    const trimestre = plan.datosInformativos.trimestre;
    const semanas = plan.semanas ?? [];

    if (semanas.length > 0) {
      for (const semana of semanas) {
        const inicio = normalizarFechaIso(semana.inicio);
        if (!inicio) {
          continue;
        }
        const finCrudo = normalizarFechaIso(semana.fin);
        const fin = finCrudo && finCrudo >= inicio ? finCrudo : inicio;

        eventos.push({
          id: `plan-${plan.id}-sem-${semana.id}`,
          tipo: 'PLANIFICACION',
          titulo: `Semana ${semana.numero} — ${plan.titulo}`,
          materia,
          curso,
          fechaInicio: inicio,
          fechaFin: fin,
          unidad: plan.unidad,
          semanaNumero: semana.numero,
          trimestre,
          resumen:
            semana.contenido.destrezas?.trim() ||
            semana.contenido.aplicacion?.trim() ||
            plan.datosInformativos.objetivoAprendizaje?.trim() ||
            '',
          aplicacion: semana.contenido.aplicacion?.trim() || '',
          indicadoresEvaluacion:
            semana.contenido.indicadoresEvaluacion?.trim() || '',
          recursos: semana.contenido.recursos?.trim() || '',
          estadoPlanificacion: plan.estado,
        });
      }
      continue;
    }

    const inicioPlan = normalizarFechaIso(plan.datosInformativos.fechaInicio);
    if (!inicioPlan) {
      continue;
    }
    const finPlanCrudo = normalizarFechaIso(plan.datosInformativos.fechaFin);
    const finPlan =
      finPlanCrudo && finPlanCrudo >= inicioPlan ? finPlanCrudo : inicioPlan;

    eventos.push({
      id: `plan-${plan.id}`,
      tipo: 'PLANIFICACION',
      titulo: `Unidad ${plan.unidad} — ${plan.titulo}`,
      materia,
      curso,
      fechaInicio: inicioPlan,
      fechaFin: finPlan,
      unidad: plan.unidad,
      trimestre,
      resumen: plan.datosInformativos.objetivoAprendizaje?.trim() || '',
      indicadoresEvaluacion:
        plan.datosInformativos.estandarAprendizaje?.trim() || '',
      estadoPlanificacion: plan.estado,
    });
  }

  return eventos.sort((a, b) => {
    const compFecha = a.fechaInicio.localeCompare(b.fechaInicio);
    if (compFecha !== 0) {
      return compFecha;
    }
    const semA = a.semanaNumero ?? 0;
    const semB = b.semanaNumero ?? 0;
    if (semA !== semB) {
      return semA - semB;
    }
    return a.titulo.localeCompare(b.titulo);
  });
}

/**
 * Transforma actividades próximas del estudiante o representado en eventos de calendario.
 */
export function construirEventosDesdeActividadesEstudiante(
  actividades: ReadonlyArray<ActividadCalendarioEstudiante>,
): EventoCalendarioPlanificacion[] {
  return actividades
    .map((act) => {
      const fecha = normalizarFechaIso(act.fechaEntrega);
      return {
        id: `act-${act.id}`,
        tipo: act.tipo,
        titulo: act.titulo,
        materia: act.materia?.trim() || 'Sin materia',
        fechaInicio: fecha,
        fechaFin: fecha,
        entregada: act.entregada,
      } satisfies EventoCalendarioPlanificacion;
    })
    .sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio));
}

/**
 * Filtra eventos de calendario por materia y tipo de evento.
 */
export function filtrarEventosCalendario(
  eventos: ReadonlyArray<EventoCalendarioPlanificacion>,
  filtros: FiltrosCalendarioPlanificacion,
): EventoCalendarioPlanificacion[] {
  const materiaFiltro = filtros.materia?.trim();
  const tipoFiltro = filtros.tipo;

  return eventos.filter((evento) => {
    if (
      materiaFiltro &&
      materiaFiltro !== 'TODAS' &&
      evento.materia !== materiaFiltro
    ) {
      return false;
    }
    if (tipoFiltro && tipoFiltro !== 'TODOS' && evento.tipo !== tipoFiltro) {
      return false;
    }
    return true;
  });
}

/**
 * Devuelve la clave de mes `YYYY-MM` a partir de una fecha ISO.
 */
export function obtenerClaveMes(fechaIso: string): string {
  const normalizada = normalizarFechaIso(fechaIso);
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalizada)) {
    return normalizada.slice(0, 7);
  }
  const ahora = new Date();
  return `${ahora.getFullYear()}-${padDos(ahora.getMonth() + 1)}`;
}

/**
 * Obtiene el mes inicial a mostrar en la vista mensual priorizando el primer evento disponible.
 */
export function obtenerMesInicial(
  eventos: ReadonlyArray<EventoCalendarioPlanificacion>,
  fechaReferencia?: Date,
): string {
  const conFecha = eventos.find((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.fechaInicio));
  if (conFecha) {
    return obtenerClaveMes(conFecha.fechaInicio);
  }
  const ref = fechaReferencia ?? new Date();
  return `${ref.getFullYear()}-${padDos(ref.getMonth() + 1)}`;
}

/**
 * Desplaza una clave `YYYY-MM` hacia adelante o atrás una cantidad de meses.
 */
export function desplazarMes(claveMes: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(claveMes);
  if (!match) {
    return obtenerMesInicial([]);
  }
  const anio = Number(match[1]);
  const mes = Number(match[2]) - 1;
  const fecha = new Date(anio, mes + delta, 1);
  return `${fecha.getFullYear()}-${padDos(fecha.getMonth() + 1)}`;
}

/**
 * Formatea una clave `YYYY-MM` como etiqueta legible en español (ej. "Diciembre 2026").
 */
export function formatearNombreMes(claveMes: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(claveMes);
  if (!match) {
    return claveMes;
  }
  const anio = Number(match[1]);
  const mesIndice = Number(match[2]) - 1;
  const nombre = NOMBRES_MESES[mesIndice];
  if (!nombre) {
    return claveMes;
  }
  return `${nombre} ${anio}`;
}

/**
 * Construye una grilla mensual completa (semanas de lunes a domingo) con los eventos asignados a cada día.
 */
export function construirGrillaMensual(
  claveMes: string,
  eventos: ReadonlyArray<EventoCalendarioPlanificacion>,
): DiaCalendarioMes[] {
  const match = /^(\d{4})-(\d{2})$/.exec(claveMes);
  if (!match) {
    return [];
  }
  const anio = Number(match[1]);
  const mesIndice = Number(match[2]) - 1;

  const primerDiaMes = new Date(anio, mesIndice, 1);
  const ultimoDiaMes = new Date(anio, mesIndice + 1, 0);

  // Convierte domingo=0..sábado=6 a desplazamiento lunes=0..domingo=6
  const offsetInicio = (primerDiaMes.getDay() + 6) % 7;
  const offsetFin = 6 - ((ultimoDiaMes.getDay() + 6) % 7);

  const fechaCursor = new Date(anio, mesIndice, 1 - offsetInicio);
  const totalDias = offsetInicio + ultimoDiaMes.getDate() + offsetFin;
  const dias: DiaCalendarioMes[] = [];

  for (let i = 0; i < totalDias; i++) {
    const fechaIso = formatearFechaIsoLocal(fechaCursor);
    const enMesActual =
      fechaCursor.getFullYear() === anio &&
      fechaCursor.getMonth() === mesIndice;
    const eventosDelDia = eventos.filter(
      (ev) =>
        /^\d{4}-\d{2}-\d{2}$/.test(ev.fechaInicio) &&
        ev.fechaInicio <= fechaIso &&
        fechaIso <= ev.fechaFin,
    );

    dias.push({
      fechaIso,
      numeroDia: fechaCursor.getDate(),
      enMesActual,
      eventos: eventosDelDia,
    });
    fechaCursor.setDate(fechaCursor.getDate() + 1);
  }

  return dias;
}
