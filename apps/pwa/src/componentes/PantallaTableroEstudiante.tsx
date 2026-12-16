import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { ErrorHttpApi, type CodigoRol } from '../api/clienteHttp';
import {
  servicioTableroEstudianteApi,
  type ActividadCalendarioEstudiante,
  type AlertaPromedioBajo,
  type BloqueHorarioEstudiante,
  type CodigoHoraClase,
  type ServicioTableroEstudianteApi,
  type TableroEstudiante,
} from '../api/tableroEstudianteApi';

export interface DefinicionDiaSemana {
  numero: 1 | 2 | 3 | 4 | 5;
  nombre: string;
  corto: string;
}

export interface DefinicionFranjaHoraria {
  codigo: CodigoHoraClase;
  etiqueta: string;
  rango: string;
}

export interface RepresentadoOpcion {
  id: string;
  nombre: string;
  curso: string;
}

export interface PropiedadesPantallaTableroEstudiante {
  /** 'tablero': promedio, alertas y actividades; 'horario': solo el horario semanal (RF-37, sección aparte). */
  seccion?: 'tablero' | 'horario';
  rolActivo?: CodigoRol;
  tableroInicial?: TableroEstudiante;
  representadosIniciales?: ReadonlyArray<RepresentadoOpcion>;
  omitirCargaRemota?: boolean;
  servicioTablero?: Pick<ServicioTableroEstudianteApi, 'obtenerMiTablero'>;
}

export const DIAS_SEMANA: ReadonlyArray<DefinicionDiaSemana> = [
  { numero: 1, nombre: 'Lunes', corto: 'Lun' },
  { numero: 2, nombre: 'Martes', corto: 'Mar' },
  { numero: 3, nombre: 'Miércoles', corto: 'Mié' },
  { numero: 4, nombre: 'Jueves', corto: 'Jue' },
  { numero: 5, nombre: 'Viernes', corto: 'Vie' },
];

export const FRANJAS_HORARIAS: ReadonlyArray<DefinicionFranjaHoraria> = [
  { codigo: 'h1', etiqueta: '1.ª hora', rango: '07:30 – 08:15' },
  { codigo: 'h2', etiqueta: '2.ª hora', rango: '08:15 – 09:00' },
  { codigo: 'h3', etiqueta: '3.ª hora', rango: '09:30 – 10:15' },
  { codigo: 'h4', etiqueta: '4.ª hora', rango: '10:15 – 11:00' },
  { codigo: 'h5', etiqueta: '5.ª hora', rango: '11:15 – 12:00' },
];

const REPRESENTADOS_DEMO: ReadonlyArray<RepresentadoOpcion> = [
  { id: 'est-rep-1', nombre: 'Sofía Mendoza', curso: '8vo EGB A' },
  { id: 'est-rep-2', nombre: 'Mateo Mendoza', curso: '10mo EGB B' },
];

const TABLERO_ESTUDIANTE_DEMO: TableroEstudiante = {
  estudianteId: 'est-demo-1',
  nombreEstudiante: 'Sofía Mendoza',
  promedioGeneral: 8.12,
  porcentajeAsistencia: 95.5,
  alertasPromedioBajo: [{ materia: 'Matemática', notaFinal: 6.45 }],
  calificaciones: [
    {
      id: 'cal-1',
      asignacionId: 'asig-mat',
      materia: 'Matemática',
      trimestre: 1,
      notaFinal: 6.45,
      cualitativo: 'C+',
    },
    {
      id: 'cal-2',
      asignacionId: 'asig-len',
      materia: 'Lengua y Literatura',
      trimestre: 1,
      notaFinal: 8.85,
      cualitativo: 'B+',
    },
    {
      id: 'cal-3',
      asignacionId: 'asig-cnn',
      materia: 'Ciencias Naturales',
      trimestre: 1,
      notaFinal: 9.2,
      cualitativo: 'A-',
    },
    {
      id: 'cal-4',
      asignacionId: 'asig-ing',
      materia: 'Inglés',
      trimestre: 1,
      notaFinal: 8.0,
      cualitativo: 'B+',
    },
  ],
  horario: [
    {
      id: 'bh-1',
      dia: 1,
      hora: 'h1',
      materia: 'Matemática',
      docente: 'Lic. C. Torres',
      aula: 'Aula 8A',
    },
    {
      id: 'bh-2',
      dia: 1,
      hora: 'h2',
      materia: 'Lengua y Literatura',
      docente: 'Lic. M. Andrade',
      aula: 'Aula 8A',
    },
    {
      id: 'bh-3',
      dia: 2,
      hora: 'h1',
      materia: 'Ciencias Naturales',
      docente: 'Lic. R. Salas',
      aula: 'Lab. 1',
    },
    {
      id: 'bh-4',
      dia: 3,
      hora: 'h3',
      materia: 'Inglés',
      docente: 'Prof. D. Vega',
      aula: 'Aula 8A',
    },
    {
      id: 'bh-5',
      dia: 4,
      hora: 'h2',
      materia: 'Matemática',
      docente: 'Lic. C. Torres',
      aula: 'Aula 8A',
    },
    {
      id: 'bh-6',
      dia: 5,
      hora: 'h4',
      materia: 'Ciencias Naturales',
      docente: 'Lic. R. Salas',
      aula: 'Lab. 1',
    },
  ],
  actividadesProximas: [
    {
      id: 'act-1',
      titulo: 'Taller de ecuaciones lineales',
      tipo: 'TAREA',
      materia: 'Matemática',
      fechaEntrega: '2026-12-09',
      entregada: false,
    },
    {
      id: 'act-2',
      titulo: 'Evaluación parcial de comprensión lectora',
      tipo: 'PRUEBA',
      materia: 'Lengua y Literatura',
      fechaEntrega: '2026-12-11',
      entregada: false,
    },
    {
      id: 'act-3',
      titulo: 'Maqueta del sistema solar',
      tipo: 'PROYECTO',
      materia: 'Ciencias Naturales',
      fechaEntrega: '2026-12-15',
      entregada: true,
    },
  ],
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
 * Construye una matriz indexada por código de hora (`h1`..`h5`) y día (`1`..`5`) para el horario semanal.
 */
export function construirMatrizHorario(
  bloques: ReadonlyArray<BloqueHorarioEstudiante>,
): Record<CodigoHoraClase, Record<number, BloqueHorarioEstudiante | undefined>> {
  const matriz: Record<
    CodigoHoraClase,
    Record<number, BloqueHorarioEstudiante | undefined>
  > = {
    h1: {},
    h2: {},
    h3: {},
    h4: {},
    h5: {},
  };

  for (const bloque of bloques) {
    if (matriz[bloque.hora]) {
      matriz[bloque.hora][bloque.dia] = bloque;
    }
  }

  return matriz;
}

/**
 * Consolida alertas de promedio menor a 7.00 desde `alertasPromedioBajo` y calificaciones sin duplicar materias.
 */
export function consolidarAlertasPromedioBajo(
  tablero: TableroEstudiante,
): AlertaPromedioBajo[] {
  const mapa = new Map<string, AlertaPromedioBajo>();

  for (const alerta of tablero.alertasPromedioBajo) {
    const clave = alerta.materia.trim().toLowerCase();
    if (!mapa.has(clave)) {
      mapa.set(clave, alerta);
    }
  }

  for (const cal of tablero.calificaciones) {
    if (cal.notaFinal < 7) {
      const nombreMateria = cal.materia?.trim() || cal.asignacionId;
      const clave = nombreMateria.toLowerCase();
      if (!mapa.has(clave)) {
        mapa.set(clave, {
          materia: nombreMateria,
          notaFinal: cal.notaFinal,
        });
      }
    }
  }

  return Array.from(mapa.values()).sort((a, b) => a.notaFinal - b.notaFinal);
}

function esTableroEstudianteValido(datos: unknown): datos is TableroEstudiante {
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
 * Pantalla del Tablero, horario semanal y calendario de actividades del Estudiante / Representante (RF-28, RF-37, RF-38).
 */
export function PantallaTableroEstudiante({
  rolActivo = 'ESTUDIANTE',
  tableroInicial = TABLERO_ESTUDIANTE_DEMO,
  representadosIniciales = REPRESENTADOS_DEMO,
  omitirCargaRemota = false,
  servicioTablero = servicioTableroEstudianteApi,
  seccion = 'tablero',
}: Readonly<PropiedadesPantallaTableroEstudiante> = {}) {
  const [trimestreFiltro, setTrimestreFiltro] = useState<0 | 1 | 2 | 3>(0);
  const [representadoId, setRepresentadoId] = useState<string>(
    representadosIniciales[0]?.id ?? '',
  );
  const [tablero, setTablero] = useState<TableroEstudiante>(tableroInicial);
  const [cargando, setCargando] = useState<boolean>(false);
  const [modoDemo, setModoDemo] = useState<boolean>(omitirCargaRemota);
  const [errorFatal, setErrorFatal] = useState<string | null>(null);

  const esRepresentante = rolActivo === 'REPRESENTANTE';

  const cargarTablero = useCallback(
    async (estudianteIdConsulta?: string) => {
      if (omitirCargaRemota) {
        return;
      }

      setCargando(true);
      setErrorFatal(null);
      try {
        const datos = await servicioTablero.obtenerMiTablero(
          estudianteIdConsulta
            ? { estudianteId: estudianteIdConsulta }
            : undefined,
        );
        if (esTableroEstudianteValido(datos)) {
          setTablero(datos);
          setModoDemo(false);
        } else {
          setTablero(tableroInicial);
          setModoDemo(true);
        }
      } catch (error) {
        if (esErrorPermisos(error)) {
          setErrorFatal(error.message);
        } else {
          setTablero(tableroInicial);
          setModoDemo(true);
        }
      } finally {
        setCargando(false);
      }
    },
    [omitirCargaRemota, servicioTablero, tableroInicial],
  );

  useEffect(() => {
    const idConsulta = esRepresentante ? representadoId : undefined;
    cargarTablero(idConsulta).catch(() => undefined);
  }, [cargarTablero, esRepresentante, representadoId]);

  const calificacionesFiltradas = useMemo(() => {
    if (trimestreFiltro === 0) {
      return tablero.calificaciones;
    }
    return tablero.calificaciones.filter(
      (c) => c.trimestre === trimestreFiltro,
    );
  }, [tablero.calificaciones, trimestreFiltro]);

  const alertasConsolidadas = useMemo(
    () => consolidarAlertasPromedioBajo(tablero),
    [tablero],
  );

  const matrizHorario = useMemo(
    () => construirMatrizHorario(tablero.horario),
    [tablero.horario],
  );

  const actividadesOrdenadas = useMemo(() => {
    const lista = tablero.actividadesProximas ?? [];
    return [...lista].sort((a, b) =>
      a.fechaEntrega.localeCompare(b.fechaEntrega),
    );
  }, [tablero.actividadesProximas]);

  return (
    <div
      data-testid="pantalla-tablero-estudiante"
      className="space-y-6 motion-reduce:transition-none"
    >
      {seccion === 'horario' ? (
        <>      {/* Horario semanal (RF-37) */}
        <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-accent-dark" aria-hidden="true" />
            <div>
              <h3 className="font-display text-lg font-bold text-primary">
                Horario semanal de clases
              </h3>
              <p className="text-xs text-slate-500">
                De lunes a viernes, por hora de clase.
              </p>
            </div>
          </div>
  
          <div className="overflow-x-auto">
            <table
              data-testid="horario-semanal-estudiante"
              className="w-full min-w-[600px] text-left border-collapse text-xs sm:text-sm"
            >
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pr-3">Bloque</th>
                  {DIAS_SEMANA.map((dia) => (
                    <th key={dia.numero} className="py-2.5 px-2">
                      {dia.nombre}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {FRANJAS_HORARIAS.map((franja) => (
                  <tr key={franja.codigo}>
                    <td className="py-3 pr-3 align-top">
                      <span className="block font-bold text-primary">
                        {franja.etiqueta}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {franja.rango}
                      </span>
                    </td>
                    {DIAS_SEMANA.map((dia) => {
                      const bloque = matrizHorario[franja.codigo][dia.numero];
                      return (
                        <td key={dia.numero} className="py-2.5 px-2 align-top">
                          {bloque ? (
                            <div className="rounded-xl bg-accent-light/60 border border-amber-200 p-2 space-y-0.5">
                              <span className="block font-semibold text-primary text-xs">
                                {bloque.materia || 'Asignatura'}
                              </span>
                              {bloque.docente && (
                                <span className="block text-[11px] text-slate-600">
                                  {bloque.docente}
                                </span>
                              )}
                              {bloque.aula && (
                                <span className="block text-[11px] font-medium text-accent-dark">
                                  {bloque.aula}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-300">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        </>
      ) : (
        <>
      {/* Cabecera y controles */}
      <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-accent-light text-accent-dark">
            Seguimiento estudiantil
          </span>
          <h2 className="font-display text-2xl font-bold text-primary">
            Tablero y horario del estudiante
          </h2>
          <p className="text-sm text-slate-600">
            Consulta tu promedio general, asistencia, alertas tempranas por
            asignatura (&lt; 7.00), horario semanal y próximas entregas.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          {esRepresentante && (
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              Representado
              <select
                data-testid="select-representado-tablero"
                value={representadoId}
                onChange={(evento) => setRepresentadoId(evento.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
              >
                {representadosIniciales.map((rep) => (
                  <option key={rep.id} value={rep.id}>
                    {rep.nombre} · {rep.curso}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
            Trimestre
            <select
              data-testid="select-trimestre-tablero-est"
              value={trimestreFiltro}
              onChange={(evento) =>
                setTrimestreFiltro(Number(evento.target.value) as 0 | 1 | 2 | 3)
              }
              className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value={0}>Todos los trimestres</option>
              <option value={1}>Trimestre 1</option>
              <option value={2}>Trimestre 2</option>
              <option value={3}>Trimestre 3</option>
            </select>
          </label>

          <button
            type="button"
            data-testid="btn-actualizar-tablero-est"
            disabled={cargando}
            onClick={() => {
              cargarTablero(
                esRepresentante ? representadoId : undefined,
              ).catch(() => undefined);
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
      </section>

      {errorFatal && (
        <div
          role="alert"
          data-testid="error-tablero-estudiante"
          className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3 text-sm text-rose-800"
        >
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-bold">No se pudo cargar el tablero</p>
            <p>{errorFatal}</p>
          </div>
        </div>
      )}

      {modoDemo && !errorFatal && (
        <div
          role="status"
          data-testid="aviso-modo-demo-est"
          className="bg-accent-light/70 border border-amber-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-xs sm:text-sm text-primary"
        >
          <Info className="w-4 h-4 text-accent-dark shrink-0" aria-hidden="true" />
          <span>
            Datos de ejemplo: tu tablero real aparecerá cuando el servidor lo publique.
          </span>
        </div>
      )}

      {/* Alerta temprana por promedio menor a 7.00 (RF-28) */}
      {alertasConsolidadas.length > 0 ? (
        <section
          aria-label="Alertas tempranas de promedio menor a 7"
          data-testid="alerta-promedio-bajo"
          className="bg-rose-50 border border-rose-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h3 className="font-display text-base font-bold text-rose-900">
                Alerta temprana: {alertasConsolidadas.length}{' '}
                {alertasConsolidadas.length === 1
                  ? 'materia con promedio menor a 7.00'
                  : 'materias con promedio menor a 7.00'}
              </h3>
              <p className="text-xs sm:text-sm text-rose-800">
                Se recomienda coordinar refuerzo académico oportuno en las
                siguientes asignaturas:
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
          data-testid="estado-sin-alertas-est"
          className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-xs sm:text-sm text-emerald-800"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span className="font-medium">
            Sin alertas académicas: todas las asignaturas registran promedio ≥
            7.00.
          </span>
        </section>
      )}

      {/* 3 Tarjetas KPI */}
      <section
        aria-label="Resumen académico del estudiante"
        className="grid grid-cols-1 sm:grid-cols-3 gap-4"
      >
        <article
          data-testid="kpi-est-promedio"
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
            {tablero.promedioGeneral.toFixed(2)}
          </p>
          <p className="text-xs text-slate-500">
            Escala oficial sobre 10.00 puntos
          </p>
        </article>

        <article
          data-testid="kpi-est-asistencia"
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
            {tablero.porcentajeAsistencia.toFixed(1)}%
          </p>
          <p className="text-xs text-slate-500">Asistencia acumulada</p>
        </article>

        <article
          data-testid="kpi-est-alertas"
          className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-2"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Alertas (&lt; 7.00)
            </span>
            <span
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                alertasConsolidadas.length > 0
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="font-display text-3xl font-bold text-primary">
            {alertasConsolidadas.length}
          </p>
          <p className="text-xs text-slate-500">
            {alertasConsolidadas.length === 0
              ? 'Rendimiento dentro del mínimo esperado'
              : 'Asignaturas que requieren refuerzo'}
          </p>
        </article>
      </section>

      {/* Avance por asignatura + Calendario de actividades */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section
          data-testid="lista-calificaciones-estudiante"
          className="xl:col-span-7 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4"
        >
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-accent-dark" aria-hidden="true" />
            <h3 className="font-display text-lg font-bold text-primary">
              Avance por asignatura
            </h3>
          </div>

          {calificacionesFiltradas.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              No hay calificaciones registradas para el trimestre seleccionado.
            </p>
          ) : (
            <ul className="space-y-3">
              {calificacionesFiltradas.map((cal) => {
                const porcentaje = Math.max(
                  0,
                  Math.min(100, (cal.notaFinal / 10) * 100),
                );
                const enRiesgo = cal.notaFinal < 7;
                return (
                  <li
                    key={cal.id}
                    className="rounded-xl bg-surface p-3.5 border border-slate-200/70 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="font-semibold text-primary">
                        {cal.materia || cal.asignacionId}
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          Trim. {cal.trimestre}
                        </span>
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            enRiesgo
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {cal.notaFinal.toFixed(2)} · {cal.cualitativo}
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          enRiesgo ? 'bg-rose-500' : 'bg-accent'
                        }`}
                        style={{ width: `${porcentaje}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section
          data-testid="calendario-actividades-estudiante"
          className="xl:col-span-5 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-accent-dark" aria-hidden="true" />
            <h3 className="font-display text-lg font-bold text-primary">
              Calendario de actividades próximas
            </h3>
          </div>

          {actividadesOrdenadas.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              No hay entregas próximas registradas en el calendario.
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
                  <div className="text-right shrink-0 space-y-1">
                    <span className="block text-xs font-mono font-semibold text-slate-600">
                      {act.fechaEntrega}
                    </span>
                    {act.entregada && (
                      <span className="inline-block text-[11px] font-semibold text-emerald-700">
                        Entregada
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
        </>
      )}
    </div>
  );
}
