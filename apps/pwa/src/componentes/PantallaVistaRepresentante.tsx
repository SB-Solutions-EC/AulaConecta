import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Info,
  RefreshCw,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import type {
  EstadoAsistencia,
  RegistroAsistencia,
} from '../api/asistenciaApi';
import { ErrorHttpApi } from '../api/clienteHttp';
import {
  servicioRepresentanteApi,
  type RepresentadoVinculado,
  type ServicioRepresentanteApi,
  type VistaCompletaRepresentante,
} from '../api/representanteApi';
import type {
  ActividadCalendarioEstudiante,
  TableroEstudiante,
} from '../api/tableroEstudianteApi';
import {
  consolidarAlertasPromedioBajo,
  construirMatrizHorario,
  DIAS_SEMANA,
  FRANJAS_HORARIAS,
} from './PantallaTableroEstudiante';

export type PestanaVistaRepresentante =
  | 'completo'
  | 'notas'
  | 'asistencia'
  | 'calendario';

export interface ResumenAsistenciaRepresentado {
  total: number;
  presentes: number;
  faltas: number;
  atrasos: number;
  justificadas: number;
}

export interface PropiedadesPantallaVistaRepresentante {
  representadosIniciales?: ReadonlyArray<RepresentadoVinculado>;
  vistaInicialPorId?: Record<string, VistaCompletaRepresentante>;
  omitirCargaRemota?: boolean;
  servicioRepresentante?: Pick<
    ServicioRepresentanteApi,
    'obtenerVistaRepresentado'
  >;
}

const REPRESENTADOS_DEMO: ReadonlyArray<RepresentadoVinculado> = [
  {
    id: 'est-rep-1',
    matriculaId: 'mat-rep-1',
    nombres: 'Sofía',
    apellidos: 'Mendoza',
    curso: '8vo EGB A',
    parentesco: 'Hija',
  },
  {
    id: 'est-rep-2',
    matriculaId: 'mat-rep-2',
    nombres: 'Mateo',
    apellidos: 'Mendoza',
    curso: '10mo EGB B',
    parentesco: 'Hijo',
  },
];

const VISTAS_DEMO: Record<string, VistaCompletaRepresentante> = {
  'est-rep-1': {
    representado: REPRESENTADOS_DEMO[0],
    tablero: {
      estudianteId: 'est-rep-1',
      nombreEstudiante: 'Sofía Mendoza',
      promedioGeneral: 8.15,
      porcentajeAsistencia: 93.8,
      alertasPromedioBajo: [{ materia: 'Matemática', notaFinal: 6.4 }],
      calificaciones: [
        {
          id: 'cal-r1-1',
          asignacionId: 'asig-mat',
          materia: 'Matemática',
          trimestre: 1,
          notaFinal: 6.4,
          cualitativo: 'C+',
        },
        {
          id: 'cal-r1-2',
          asignacionId: 'asig-len',
          materia: 'Lengua y Literatura',
          trimestre: 1,
          notaFinal: 8.95,
          cualitativo: 'B+',
        },
        {
          id: 'cal-r1-3',
          asignacionId: 'asig-cnn',
          materia: 'Ciencias Naturales',
          trimestre: 1,
          notaFinal: 9.1,
          cualitativo: 'A-',
        },
      ],
      horario: [
        {
          id: 'h-r1-1',
          dia: 1,
          hora: 'h1',
          materia: 'Matemática',
          docente: 'Lic. C. Torres',
          aula: 'Aula 8A',
        },
        {
          id: 'h-r1-2',
          dia: 2,
          hora: 'h2',
          materia: 'Lengua y Literatura',
          docente: 'Lic. M. Andrade',
          aula: 'Aula 8A',
        },
        {
          id: 'h-r1-3',
          dia: 4,
          hora: 'h3',
          materia: 'Ciencias Naturales',
          docente: 'Lic. R. Salas',
          aula: 'Lab. 1',
        },
      ],
      actividadesProximas: [
        {
          id: 'act-r1-1',
          titulo: 'Práctica de fracciones algebraicas',
          tipo: 'TAREA',
          materia: 'Matemática',
          fechaEntrega: '2026-12-16',
          entregada: false,
        },
        {
          id: 'act-r1-2',
          titulo: 'Exposición oral de ecosistema andino',
          tipo: 'PROYECTO',
          materia: 'Ciencias Naturales',
          fechaEntrega: '2026-12-18',
          entregada: false,
        },
      ],
    },
    asistencias: [
      {
        id: 'asis-r1-1',
        asignacionId: 'Matemática',
        matriculaId: 'mat-rep-1',
        fecha: '2026-12-11',
        estado: 'FALTA',
        justificacion: 'Reposo médico certificado',
        estadoJustificacion: 'SOLICITADA',
        version: 1,
      },
      {
        id: 'asis-r1-2',
        asignacionId: 'Lengua y Literatura',
        matriculaId: 'mat-rep-1',
        fecha: '2026-12-10',
        estado: 'ATRASO',
        justificacion: null,
        estadoJustificacion: null,
        version: 1,
      },
      {
        id: 'asis-r1-3',
        asignacionId: 'Ciencias Naturales',
        matriculaId: 'mat-rep-1',
        fecha: '2026-12-09',
        estado: 'PRESENTE',
        justificacion: null,
        estadoJustificacion: null,
        version: 1,
      },
      {
        id: 'asis-r1-4',
        asignacionId: 'Matemática',
        matriculaId: 'mat-rep-1',
        fecha: '2026-12-08',
        estado: 'JUSTIFICADA',
        justificacion: 'Cita odontológica',
        estadoJustificacion: 'APROBADA',
        version: 2,
      },
    ],
  },
  'est-rep-2': {
    representado: REPRESENTADOS_DEMO[1],
    tablero: {
      estudianteId: 'est-rep-2',
      nombreEstudiante: 'Mateo Mendoza',
      promedioGeneral: 9.05,
      porcentajeAsistencia: 98.5,
      alertasPromedioBajo: [],
      calificaciones: [
        {
          id: 'cal-r2-1',
          asignacionId: 'asig-fis',
          materia: 'Física',
          trimestre: 1,
          notaFinal: 9.05,
          cualitativo: 'A-',
        },
      ],
      horario: [
        {
          id: 'h-r2-1',
          dia: 3,
          hora: 'h1',
          materia: 'Física',
          docente: 'Ing. L. Paredes',
          aula: 'Aula 10B',
        },
      ],
      actividadesProximas: [
        {
          id: 'act-r2-1',
          titulo: 'Evaluación de cinemática',
          tipo: 'PRUEBA',
          materia: 'Física',
          fechaEntrega: '2026-12-17',
          entregada: false,
        },
      ],
    },
    asistencias: [
      {
        id: 'asis-r2-1',
        asignacionId: 'Física',
        matriculaId: 'mat-rep-2',
        fecha: '2026-12-11',
        estado: 'PRESENTE',
        justificacion: null,
        estadoJustificacion: null,
        version: 1,
      },
    ],
  },
};

const CLASE_ESTADO_ASISTENCIA: Record<
  EstadoAsistencia,
  { etiqueta: string; claseBadge: string }
> = {
  PRESENTE: {
    etiqueta: 'Presente',
    claseBadge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  FALTA: {
    etiqueta: 'Falta',
    claseBadge: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  ATRASO: {
    etiqueta: 'Atraso',
    claseBadge: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  JUSTIFICADA: {
    etiqueta: 'Justificada',
    claseBadge: 'bg-sky-100 text-sky-800 border-sky-200',
  },
};

const CLASE_TIPO_ACTIVIDAD: Record<
  ActividadCalendarioEstudiante['tipo'],
  string
> = {
  TAREA: 'bg-sky-100 text-sky-800 border-sky-200',
  PRUEBA: 'bg-rose-100 text-rose-800 border-rose-200',
  PROYECTO: 'bg-accent-light text-accent-dark border-amber-200',
};

/**
 * Calcula totales por estado de asistencia para el representado activo.
 */
export function calcularResumenAsistenciaRepresentado(
  registros: ReadonlyArray<RegistroAsistencia>,
): ResumenAsistenciaRepresentado {
  let presentes = 0;
  let faltas = 0;
  let atrasos = 0;
  let justificadas = 0;

  for (const reg of registros) {
    switch (reg.estado) {
      case 'PRESENTE':
        presentes += 1;
        break;
      case 'FALTA':
        faltas += 1;
        break;
      case 'ATRASO':
        atrasos += 1;
        break;
      case 'JUSTIFICADA':
        justificadas += 1;
        break;
    }
  }

  return {
    total: registros.length,
    presentes,
    faltas,
    atrasos,
    justificadas,
  };
}

function esTableroValido(datos: unknown): datos is TableroEstudiante {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
    return false;
  }
  const cand = datos as Partial<TableroEstudiante>;
  return (
    typeof cand.estudianteId === 'string' &&
    typeof cand.promedioGeneral === 'number' &&
    typeof cand.porcentajeAsistencia === 'number' &&
    Array.isArray(cand.alertasPromedioBajo) &&
    Array.isArray(cand.calificaciones) &&
    Array.isArray(cand.horario)
  );
}

function esErrorPermisos(error: unknown): error is ErrorHttpApi {
  return (
    error instanceof ErrorHttpApi &&
    (error.estado === 401 || error.estado === 403 || error.estado === 400)
  );
}

/**
 * Vista completa del representante (RF-38): consolida notas, alertas < 7.00, asistencias y calendario de cada representado.
 */
export function PantallaVistaRepresentante({
  representadosIniciales = REPRESENTADOS_DEMO,
  vistaInicialPorId = VISTAS_DEMO,
  omitirCargaRemota = false,
  servicioRepresentante = servicioRepresentanteApi,
}: Readonly<PropiedadesPantallaVistaRepresentante> = {}) {
  const [representadoId, setRepresentadoId] = useState<string>(
    representadosIniciales[0]?.id ?? '',
  );
  const [pestana, setPestana] = useState<PestanaVistaRepresentante>('completo');
  const [trimestreFiltro, setTrimestreFiltro] = useState<0 | 1 | 2 | 3>(0);
  const [estadoAsistenciaFiltro, setEstadoAsistenciaFiltro] = useState<
    'TODOS' | EstadoAsistencia
  >('TODOS');

  const representadoActivo = useMemo(
    () =>
      representadosIniciales.find((r) => r.id === representadoId) ??
      representadosIniciales[0],
    [representadosIniciales, representadoId],
  );

  const respaldoInicial = useMemo(
    () =>
      vistaInicialPorId[representadoId] ?? Object.values(vistaInicialPorId)[0],
    [vistaInicialPorId, representadoId],
  );

  const [vista, setVista] = useState<VistaCompletaRepresentante>(respaldoInicial);
  const [cargando, setCargando] = useState<boolean>(false);
  const [modoDemo, setModoDemo] = useState<boolean>(omitirCargaRemota);
  const [errorFatal, setErrorFatal] = useState<string | null>(null);

  const cargarVista = useCallback(async () => {
    if (!representadoActivo) {
      return;
    }
    const respaldo =
      vistaInicialPorId[representadoActivo.id] ??
      Object.values(vistaInicialPorId)[0];

    if (omitirCargaRemota) {
      setVista(respaldo);
      setModoDemo(true);
      return;
    }

    setCargando(true);
    setErrorFatal(null);
    try {
      const remota =
        await servicioRepresentante.obtenerVistaRepresentado(
          representadoActivo,
        );
      if (esTableroValido(remota.tablero)) {
        setVista(remota);
        setModoDemo(false);
      } else {
        setVista(respaldo);
        setModoDemo(true);
      }
    } catch (error) {
      if (esErrorPermisos(error)) {
        setErrorFatal(error.message);
      } else {
        setVista(respaldo);
        setModoDemo(true);
      }
    } finally {
      setCargando(false);
    }
  }, [
    omitirCargaRemota,
    representadoActivo,
    servicioRepresentante,
    vistaInicialPorId,
  ]);

  useEffect(() => {
    cargarVista().catch(() => undefined);
  }, [cargarVista]);

  const alertasConsolidadas = useMemo(
    () => consolidarAlertasPromedioBajo(vista.tablero),
    [vista.tablero],
  );

  const resumenAsistencia = useMemo(
    () => calcularResumenAsistenciaRepresentado(vista.asistencias),
    [vista.asistencias],
  );

  const calificacionesFiltradas = useMemo(() => {
    if (trimestreFiltro === 0) {
      return vista.tablero.calificaciones;
    }
    return vista.tablero.calificaciones.filter(
      (c) => c.trimestre === trimestreFiltro,
    );
  }, [vista.tablero.calificaciones, trimestreFiltro]);

  const asistenciasFiltradas = useMemo(() => {
    const ordenadas = [...vista.asistencias].sort((a, b) =>
      b.fecha.localeCompare(a.fecha),
    );
    if (estadoAsistenciaFiltro === 'TODOS') {
      return ordenadas;
    }
    return ordenadas.filter((a) => a.estado === estadoAsistenciaFiltro);
  }, [vista.asistencias, estadoAsistenciaFiltro]);

  const actividadesOrdenadas = useMemo(() => {
    const lista = vista.tablero.actividadesProximas ?? [];
    return [...lista].sort((a, b) =>
      a.fechaEntrega.localeCompare(b.fechaEntrega),
    );
  }, [vista.tablero.actividadesProximas]);

  const matrizHorario = useMemo(
    () => construirMatrizHorario(vista.tablero.horario),
    [vista.tablero.horario],
  );

  const mostrarNotas = pestana === 'completo' || pestana === 'notas';
  const mostrarAsistencia = pestana === 'completo' || pestana === 'asistencia';
  const mostrarCalendario = pestana === 'completo' || pestana === 'calendario';

  return (
    <div
      data-testid="pantalla-vista-representante"
      className="space-y-6 motion-reduce:transition-none"
    >
      {/* Cabecera con selector de representado y pestañas */}
      <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-accent-light text-accent-dark">
              <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
              RF-38 · Portal del Representante
            </span>
            <h2 className="font-display text-2xl font-bold text-primary">
              Vista del representante
            </h2>
            <p className="text-sm text-slate-600">
              Seguimiento integral de notas, inasistencias, alertas tempranas
              (&lt; 7.00) y calendario académico por representado.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              Representado seleccionado
              <select
                data-testid="select-representado-vista"
                value={representadoId}
                onChange={(evento) => setRepresentadoId(evento.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
              >
                {representadosIniciales.map((rep) => (
                  <option key={rep.id} value={rep.id}>
                    {rep.nombres} {rep.apellidos} · {rep.curso} ({rep.parentesco})
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              data-testid="btn-actualizar-rep"
              disabled={cargando}
              onClick={() => {
                cargarVista().catch(() => undefined);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent hover:bg-accent-dark disabled:opacity-60 text-white text-sm font-semibold transition-colors motion-reduce:transition-none cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${cargando ? 'animate-spin motion-reduce:animate-none' : ''}`}
                aria-hidden="true"
              />
              {cargando ? 'Actualizando…' : 'Actualizar'}
            </button>
          </div>
        </div>

        {/* Navegación por pestañas */}
        <div
          role="tablist"
          aria-label="Secciones de la vista del representante"
          className="flex flex-wrap gap-2 pt-2 border-t border-slate-100"
        >
          {(
            [
              { id: 'completo', etiqueta: 'Vista completa' },
              { id: 'notas', etiqueta: 'Notas y alertas' },
              { id: 'asistencia', etiqueta: 'Asistencia' },
              { id: 'calendario', etiqueta: 'Calendario y horario' },
            ] as const
          ).map((item) => {
            const activa = pestana === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={activa}
                data-testid={`tab-rep-${item.id}`}
                onClick={() => setPestana(item.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
                  activa
                    ? 'bg-primary text-white shadow-sm'
                    : 'bg-surface text-slate-700 hover:bg-slate-200/70'
                }`}
              >
                {item.etiqueta}
              </button>
            );
          })}
        </div>
      </section>

      {errorFatal && (
        <div
          role="alert"
          data-testid="error-vista-representante"
          className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3 text-sm text-rose-800"
        >
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-bold">Acceso restringido</p>
            <p>{errorFatal}</p>
          </div>
        </div>
      )}

      {modoDemo && !errorFatal && (
        <div
          role="status"
          data-testid="aviso-modo-demo-rep"
          className="bg-accent-light/70 border border-amber-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-xs sm:text-sm text-primary"
        >
          <Info className="w-4 h-4 text-accent-dark shrink-0" aria-hidden="true" />
          <span>
            Mostrando datos de demostración mientras{' '}
            <code className="font-mono">ms-academico</code> no está conectado en
            esta vista.
          </span>
        </div>
      )}

      {/* Alerta temprana < 7.00 */}
      {alertasConsolidadas.length > 0 ? (
        <section
          aria-label="Alertas tempranas del representado"
          data-testid="alerta-rep-promedio-bajo"
          className="bg-rose-50 border border-rose-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h3 className="font-display text-base font-bold text-rose-900">
                Alerta académica en {vista.representado.nombres}:{' '}
                {alertasConsolidadas.length}{' '}
                {alertasConsolidadas.length === 1
                  ? 'materia menor a 7.00'
                  : 'materias menores a 7.00'}
              </h3>
              <p className="text-xs sm:text-sm text-rose-800">
                Acompañamiento sugerido en asignaturas por debajo del mínimo:
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {alertasConsolidadas.map((alerta) => (
              <span
                key={alerta.materia}
                className="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-xs font-bold text-rose-800"
              >
                {alerta.materia}: {alerta.notaFinal.toFixed(2)}
              </span>
            ))}
          </div>
        </section>
      ) : (
        <section
          data-testid="estado-rep-sin-alertas"
          className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-xs sm:text-sm text-emerald-800"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span className="font-medium">
            {vista.representado.nombres} mantiene todas sus asignaturas con
            promedio ≥ 7.00.
          </span>
        </section>
      )}

      {/* 4 Tarjetas KPI */}
      <section
        aria-label="Indicadores del representado"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <article
          data-testid="kpi-rep-promedio"
          className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-2"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Promedio general
            </span>
            <span className="w-9 h-9 rounded-xl bg-accent-light text-accent-dark flex items-center justify-center">
              <Award className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="font-display text-3xl font-bold text-primary">
            {vista.tablero.promedioGeneral.toFixed(2)}
          </p>
          <p className="text-xs text-slate-500">{vista.representado.curso}</p>
        </article>

        <article
          data-testid="kpi-rep-asistencia"
          className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-2"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Asistencia
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="font-display text-3xl font-bold text-primary">
            {vista.tablero.porcentajeAsistencia.toFixed(1)}%
          </p>
          <p className="text-xs text-slate-500">
            {resumenAsistencia.total} registros evaluados
          </p>
        </article>

        <article
          data-testid="kpi-rep-alertas"
          className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-2"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Alertas (&lt; 7.00)
            </span>
            <span className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="font-display text-3xl font-bold text-primary">
            {alertasConsolidadas.length}
          </p>
          <p className="text-xs text-slate-500">Asignaturas en seguimiento</p>
        </article>

        <article
          data-testid="kpi-rep-inasistencias"
          className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-2"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Faltas y atrasos
            </span>
            <span className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <CalendarCheck className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="font-display text-3xl font-bold text-primary">
            {resumenAsistencia.faltas + resumenAsistencia.atrasos}
          </p>
          <p className="text-xs text-slate-500">
            {resumenAsistencia.faltas} faltas · {resumenAsistencia.atrasos}{' '}
            atrasos
          </p>
        </article>
      </section>

      {/* Sección Notas */}
      {mostrarNotas && (
        <section
          data-testid="seccion-rep-notas"
          className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-accent-dark" aria-hidden="true" />
              <h3 className="font-display text-lg font-bold text-primary">
                Calificaciones por asignatura
              </h3>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              Trimestre
              <select
                data-testid="select-rep-trimestre"
                value={trimestreFiltro}
                onChange={(evento) =>
                  setTrimestreFiltro(
                    Number(evento.target.value) as 0 | 1 | 2 | 3,
                  )
                }
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-surface text-xs sm:text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <option value={0}>Todos</option>
                <option value={1}>Trimestre 1</option>
                <option value={2}>Trimestre 2</option>
                <option value={3}>Trimestre 3</option>
              </select>
            </label>
          </div>

          {calificacionesFiltradas.length === 0 ? (
            <p className="text-sm text-slate-500 py-3">
              No existen calificaciones registradas para el trimestre elegido.
            </p>
          ) : (
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {calificacionesFiltradas.map((cal) => {
                const porcentaje = Math.max(
                  0,
                  Math.min(100, (cal.notaFinal / 10) * 100),
                );
                const enRiesgo = cal.notaFinal < 7;
                return (
                  <li
                    key={cal.id}
                    className="rounded-xl bg-surface p-4 border border-slate-200/70 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-primary">
                        {cal.materia || cal.asignacionId}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          enRiesgo
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {cal.notaFinal.toFixed(2)} · {cal.cualitativo}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          enRiesgo ? 'bg-rose-500' : 'bg-accent'
                        }`}
                        style={{ width: `${porcentaje}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Trimestre {cal.trimestre}
                      {enRiesgo ? ' · Requiere refuerzo académico' : ''}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Sección Asistencia */}
      {mostrarAsistencia && (
        <section
          data-testid="seccion-rep-asistencia"
          className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarCheck
                className="w-5 h-5 text-accent-dark"
                aria-hidden="true"
              />
              <h3 className="font-display text-lg font-bold text-primary">
                Historial de asistencia
              </h3>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              Estado
              <select
                data-testid="select-rep-estado-asistencia"
                value={estadoAsistenciaFiltro}
                onChange={(evento) =>
                  setEstadoAsistenciaFiltro(
                    evento.target.value as 'TODOS' | EstadoAsistencia,
                  )
                }
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-surface text-xs sm:text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <option value="TODOS">Todos</option>
                <option value="PRESENTE">Presente</option>
                <option value="FALTA">Falta</option>
                <option value="ATRASO">Atraso</option>
                <option value="JUSTIFICADA">Justificada</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
              <span className="font-semibold text-emerald-700 block">
                Presentes
              </span>
              <span className="font-display text-xl font-bold text-emerald-900">
                {resumenAsistencia.presentes}
              </span>
            </div>
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
              <span className="font-semibold text-rose-700 block">Faltas</span>
              <span className="font-display text-xl font-bold text-rose-900">
                {resumenAsistencia.faltas}
              </span>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
              <span className="font-semibold text-amber-800 block">Atrasos</span>
              <span className="font-display text-xl font-bold text-amber-900">
                {resumenAsistencia.atrasos}
              </span>
            </div>
            <div className="rounded-xl bg-sky-50 border border-sky-200 p-3">
              <span className="font-semibold text-sky-800 block">
                Justificadas
              </span>
              <span className="font-display text-xl font-bold text-sky-900">
                {resumenAsistencia.justificadas}
              </span>
            </div>
          </div>

          {asistenciasFiltradas.length === 0 ? (
            <p className="text-sm text-slate-500 py-3">
              No hay registros de asistencia para el filtro seleccionado.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-3">Fecha</th>
                    <th className="py-2 px-3">Asignatura / Registro</th>
                    <th className="py-2 px-3">Estado</th>
                    <th className="py-2 pl-3">Justificación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {asistenciasFiltradas.map((reg) => {
                    const meta = CLASE_ESTADO_ASISTENCIA[reg.estado];
                    return (
                      <tr key={reg.id}>
                        <td className="py-2.5 pr-3 font-mono text-slate-600">
                          {reg.fecha}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-primary">
                          {reg.asignacionId}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.claseBadge}`}
                          >
                            {meta.etiqueta}
                          </span>
                        </td>
                        <td className="py-2.5 pl-3 text-slate-600">
                          {reg.justificacion || '—'}
                          {reg.estadoJustificacion
                            ? ` (${reg.estadoJustificacion})`
                            : ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Sección Calendario y horario */}
      {mostrarCalendario && (
        <section
          data-testid="seccion-rep-calendario"
          className="grid grid-cols-1 xl:grid-cols-12 gap-5"
        >
          <div className="xl:col-span-5 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-accent-dark" aria-hidden="true" />
              <h3 className="font-display text-lg font-bold text-primary">
                Calendario de entregas próximas
              </h3>
            </div>

            {actividadesOrdenadas.length === 0 ? (
              <p className="text-sm text-slate-500 py-3">
                No hay tareas o evaluaciones próximas programadas.
              </p>
            ) : (
              <ul className="space-y-3">
                {actividadesOrdenadas.map((act) => (
                  <li
                    key={act.id}
                    className="rounded-xl bg-surface p-3.5 border border-slate-200/70 flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${CLASE_TIPO_ACTIVIDAD[act.tipo]}`}
                        >
                          {act.tipo}
                        </span>
                        <span className="text-xs font-semibold text-slate-600">
                          {act.materia}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-primary">
                        {act.titulo}
                      </p>
                    </div>
                    <span className="text-xs font-mono font-semibold text-slate-600 shrink-0">
                      {act.fechaEntrega}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="xl:col-span-7 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4">
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-accent-dark" aria-hidden="true" />
              <h3 className="font-display text-lg font-bold text-primary">
                Horario semanal del representado
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-2">Hora</th>
                    {DIAS_SEMANA.map((dia) => (
                      <th key={dia.numero} className="py-2 px-2">
                        {dia.corto}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {FRANJAS_HORARIAS.map((franja) => (
                    <tr key={franja.codigo}>
                      <td className="py-2.5 pr-2 font-bold text-primary">
                        {franja.etiqueta}
                      </td>
                      {DIAS_SEMANA.map((dia) => {
                        const bloque = matrizHorario[franja.codigo][dia.numero];
                        return (
                          <td key={dia.numero} className="py-2 px-2">
                            {bloque ? (
                              <div className="rounded-lg bg-accent-light/60 border border-amber-200 px-2 py-1.5">
                                <span className="block font-semibold text-primary text-xs">
                                  {bloque.materia || 'Clase'}
                                </span>
                                {bloque.aula && (
                                  <span className="block text-[10px] text-accent-dark">
                                    {bloque.aula}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
