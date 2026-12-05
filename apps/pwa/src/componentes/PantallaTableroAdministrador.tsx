import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Info,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  servicioAcademicoConfigApi,
  type AnioLectivo,
} from '../api/academicoConfigApi';
import { ErrorHttpApi } from '../api/clienteHttp';
import {
  servicioTableroAdministradorApi,
  type CursoTableroInstitucional,
  type TableroInstitucional,
} from '../api/tableroAdministradorApi';

export type EstadoPromedioCurso = 'OPTIMO' | 'ACEPTABLE' | 'RIESGO';

export type CriterioOrdenCursos =
  | 'nombre'
  | 'promedio-desc'
  | 'promedio-asc'
  | 'riesgo-desc';

export interface ResumenTableroAdministrador {
  totalCursos: number;
  totalEnRiesgo: number;
  porcentajeEnRiesgo: number;
  cursosSobresalientes: number;
  cursosSatisfactorios: number;
  cursosBajoMinimo: number;
  mejorCurso: CursoTableroInstitucional | null;
  cursoPrioritario: CursoTableroInstitucional | null;
}

export interface PropiedadesPantallaTableroAdministrador {
  tableroInicial?: TableroInstitucional;
  aniosIniciales?: ReadonlyArray<AnioLectivo>;
  omitirCargaRemota?: boolean;
}

const ANIOS_DEMO: ReadonlyArray<AnioLectivo> = [
  {
    id: 'demo-anio-2026',
    nombre: '2026 - 2027',
    inicio: '2026-09-01',
    fin: '2027-06-30',
    activo: true,
    version: 1,
  },
];

const TABLERO_DEMO: TableroInstitucional = {
  totalEstudiantes: 184,
  promedioGeneral: 8.18,
  porcentajeAsistencia: 93.4,
  planificacionesPendientes: 5,
  cursos: [
    { cursoId: 'cur-8a', nombre: '8vo EGB A', promedio: 8.65, enRiesgo: 2 },
    { cursoId: 'cur-8b', nombre: '8vo EGB B', promedio: 7.42, enRiesgo: 6 },
    { cursoId: 'cur-9a', nombre: '9no EGB A', promedio: 9.12, enRiesgo: 1 },
    { cursoId: 'cur-10a', nombre: '10mo EGB A', promedio: 6.84, enRiesgo: 8 },
    { cursoId: 'cur-1bgu', nombre: '1ro BGU A', promedio: 8.88, enRiesgo: 2 },
  ],
};

const METADATOS_ESTADO: Record<
  EstadoPromedioCurso,
  {
    etiqueta: string;
    colorHex: string;
    claseBadge: string;
    claseTexto: string;
  }
> = {
  OPTIMO: {
    etiqueta: 'Sobresaliente (≥ 9.00)',
    colorHex: '#10b981',
    claseBadge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    claseTexto: 'text-emerald-700',
  },
  ACEPTABLE: {
    etiqueta: 'Satisfactorio (7.00 – 8.99)',
    colorHex: '#E8833A',
    claseBadge: 'bg-accent-light text-accent-dark border-amber-200',
    claseTexto: 'text-accent-dark',
  },
  RIESGO: {
    etiqueta: 'Requiere apoyo (< 7.00)',
    colorHex: '#e11d48',
    claseBadge: 'bg-rose-100 text-rose-800 border-rose-200',
    claseTexto: 'text-rose-700',
  },
};

/**
 * Clasifica el promedio de un curso según el umbral institucional de 7.00 y excelencia de 9.00.
 */
export function clasificarPromedioCurso(promedio: number): EstadoPromedioCurso {
  if (promedio >= 9) {
    return 'OPTIMO';
  }
  if (promedio >= 7) {
    return 'ACEPTABLE';
  }
  return 'RIESGO';
}

/**
 * Calcula métricas derivadas, distribución de desempeño y cursos destacados del tablero institucional.
 */
export function calcularResumenTablero(
  tablero: TableroInstitucional,
): ResumenTableroAdministrador {
  const totalCursos = tablero.cursos.length;
  let totalEnRiesgo = 0;
  let cursosSobresalientes = 0;
  let cursosSatisfactorios = 0;
  let cursosBajoMinimo = 0;
  let mejorCurso: CursoTableroInstitucional | null = null;
  let cursoPrioritario: CursoTableroInstitucional | null = null;

  for (const curso of tablero.cursos) {
    totalEnRiesgo += curso.enRiesgo;
    const estado = clasificarPromedioCurso(curso.promedio);
    if (estado === 'OPTIMO') {
      cursosSobresalientes += 1;
    } else if (estado === 'ACEPTABLE') {
      cursosSatisfactorios += 1;
    } else {
      cursosBajoMinimo += 1;
    }

    if (!mejorCurso || curso.promedio > mejorCurso.promedio) {
      mejorCurso = curso;
    }
    if (
      !cursoPrioritario ||
      curso.enRiesgo > cursoPrioritario.enRiesgo ||
      (curso.enRiesgo === cursoPrioritario.enRiesgo &&
        curso.promedio < cursoPrioritario.promedio)
    ) {
      cursoPrioritario = curso;
    }
  }

  const porcentajeEnRiesgo =
    tablero.totalEstudiantes > 0
      ? Math.round((totalEnRiesgo / tablero.totalEstudiantes) * 1000) / 10
      : 0;

  return {
    totalCursos,
    totalEnRiesgo,
    porcentajeEnRiesgo,
    cursosSobresalientes,
    cursosSatisfactorios,
    cursosBajoMinimo,
    mejorCurso,
    cursoPrioritario,
  };
}

function ordenarCursosTablero(
  cursos: ReadonlyArray<CursoTableroInstitucional>,
  criterio: CriterioOrdenCursos,
): CursoTableroInstitucional[] {
  const copia = [...cursos];
  switch (criterio) {
    case 'promedio-desc':
      return copia.sort((a, b) => b.promedio - a.promedio);
    case 'promedio-asc':
      return copia.sort((a, b) => a.promedio - b.promedio);
    case 'riesgo-desc':
      return copia.sort(
        (a, b) => b.enRiesgo - a.enRiesgo || a.promedio - b.promedio,
      );
    default:
      return copia.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }
}

function esErrorPermisos(error: unknown): error is ErrorHttpApi {
  return error instanceof ErrorHttpApi && (error.estado === 401 || error.estado === 403);
}

function esTableroValido(datos: unknown): datos is TableroInstitucional {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
    return false;
  }
  const candidato = datos as Partial<TableroInstitucional>;
  return (
    typeof candidato.totalEstudiantes === 'number' &&
    typeof candidato.promedioGeneral === 'number' &&
    typeof candidato.porcentajeAsistencia === 'number' &&
    typeof candidato.planificacionesPendientes === 'number' &&
    Array.isArray(candidato.cursos)
  );
}

interface PropiedadesGraficoPromedio {
  cursos: ReadonlyArray<CursoTableroInstitucional>;
  cursoSeleccionadoId: string | null;
  alSeleccionarCurso: (cursoId: string) => void;
}

function GraficoBarrasPromedio({
  cursos,
  cursoSeleccionadoId,
  alSeleccionarCurso,
}: Readonly<PropiedadesGraficoPromedio>) {
  const ancho = Math.max(460, cursos.length * 84 + 70);
  const alto = 230;
  const margenIzquierdo = 44;
  const margenDerecho = 18;
  const margenSuperior = 18;
  const margenInferior = 44;
  const altoUtil = alto - margenSuperior - margenInferior;
  const anchoUtil = ancho - margenIzquierdo - margenDerecho;
  const paso = anchoUtil / Math.max(cursos.length, 1);
  const anchoBarra = Math.min(44, Math.max(22, paso * 0.56));
  const yUmbralMinimo = margenSuperior + altoUtil * (1 - 7 / 10);

  return (
    <div className="overflow-x-auto">
      <svg
        data-testid="grafico-promedio-cursos"
        role="img"
        aria-label="Gráfico de barras de rendimiento promedio por curso sobre 10 puntos"
        viewBox={`0 0 ${ancho} ${alto}`}
        className="w-full min-w-[340px] h-56 select-none"
      >
        {[0, 2.5, 5, 7, 10].map((valor) => {
          const y = margenSuperior + altoUtil * (1 - valor / 10);
          return (
            <g key={valor}>
              <line
                x1={margenIzquierdo}
                y1={y}
                x2={ancho - margenDerecho}
                y2={y}
                stroke={valor === 7 ? '#e11d48' : '#e2e8f0'}
                strokeWidth={valor === 7 ? 1.5 : 1}
                strokeDasharray={valor === 7 ? '5 4' : undefined}
              />
              <text
                x={margenIzquierdo - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill={valor === 7 ? '#be123c' : '#64748b'}
                fontWeight={valor === 7 ? 700 : 500}
              >
                {valor === 7 ? '7.0' : valor}
              </text>
            </g>
          );
        })}

        <text
          x={ancho - margenDerecho}
          y={yUmbralMinimo - 5}
          textAnchor="end"
          fontSize="10"
          fontWeight={700}
          fill="#be123c"
        >
          Mínimo 7.00
        </text>

        {cursos.map((curso, indice) => {
          const promedioAcotado = Math.max(0, Math.min(10, curso.promedio));
          const alturaBarra = (promedioAcotado / 10) * altoUtil;
          const x = margenIzquierdo + paso * indice + (paso - anchoBarra) / 2;
          const y = margenSuperior + altoUtil - alturaBarra;
          const estado = clasificarPromedioCurso(curso.promedio);
          const seleccionado = curso.cursoId === cursoSeleccionadoId;
          const etiquetaCorta =
            curso.nombre.length > 11
              ? `${curso.nombre.slice(0, 10)}…`
              : curso.nombre;

          return (
            <g
              key={curso.cursoId}
              className="cursor-pointer"
              onClick={() => alSeleccionarCurso(curso.cursoId)}
            >
              <rect
                x={x}
                y={y}
                width={anchoBarra}
                height={Math.max(alturaBarra, 4)}
                rx={6}
                fill={METADATOS_ESTADO[estado].colorHex}
                stroke={seleccionado ? '#1E3A5F' : 'transparent'}
                strokeWidth={seleccionado ? 2.5 : 0}
                opacity={cursoSeleccionadoId && !seleccionado ? 0.65 : 1}
              />
              <text
                x={x + anchoBarra / 2}
                y={Math.max(12, y - 5)}
                textAnchor="middle"
                fontSize="11"
                fontWeight={700}
                fill="#1E3A5F"
              >
                {curso.promedio.toFixed(2)}
              </text>
              <text
                x={x + anchoBarra / 2}
                y={alto - 18}
                textAnchor="middle"
                fontSize="10.5"
                fontWeight={seleccionado ? 700 : 500}
                fill="#334155"
              >
                {etiquetaCorta}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

interface PropiedadesGraficoAnillo {
  resumen: ResumenTableroAdministrador;
}

function GraficoAnilloDistribucion({
  resumen,
}: Readonly<PropiedadesGraficoAnillo>) {
  const radio = 54;
  const circunferencia = 2 * Math.PI * radio;
  const segmentos: Array<{
    clave: EstadoPromedioCurso;
    cantidad: number;
    color: string;
    etiqueta: string;
  }> = [
    {
      clave: 'OPTIMO',
      cantidad: resumen.cursosSobresalientes,
      color: METADATOS_ESTADO.OPTIMO.colorHex,
      etiqueta: METADATOS_ESTADO.OPTIMO.etiqueta,
    },
    {
      clave: 'ACEPTABLE',
      cantidad: resumen.cursosSatisfactorios,
      color: METADATOS_ESTADO.ACEPTABLE.colorHex,
      etiqueta: METADATOS_ESTADO.ACEPTABLE.etiqueta,
    },
    {
      clave: 'RIESGO',
      cantidad: resumen.cursosBajoMinimo,
      color: METADATOS_ESTADO.RIESGO.colorHex,
      etiqueta: METADATOS_ESTADO.RIESGO.etiqueta,
    },
  ];

  let acumulado = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <svg
        data-testid="grafico-distribucion-cursos"
        role="img"
        aria-label="Gráfico de anillo de distribución de cursos por nivel de desempeño"
        viewBox="0 0 150 150"
        className="w-36 h-36 shrink-0"
      >
        <circle
          cx="75"
          cy="75"
          r={radio}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="18"
        />
        {resumen.totalCursos > 0 &&
          segmentos.map((seg) => {
            if (seg.cantidad === 0) {
              return null;
            }
            const longitud = (seg.cantidad / resumen.totalCursos) * circunferencia;
            const dashOffset = -acumulado;
            acumulado += longitud;
            return (
              <circle
                key={seg.clave}
                cx="75"
                cy="75"
                r={radio}
                fill="none"
                stroke={seg.color}
                strokeWidth="18"
                strokeDasharray={`${longitud} ${circunferencia}`}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 75 75)"
              />
            );
          })}
        <text
          x="75"
          y="71"
          textAnchor="middle"
          fontSize="22"
          fontWeight={800}
          fill="#1E3A5F"
        >
          {resumen.totalCursos}
        </text>
        <text
          x="75"
          y="89"
          textAnchor="middle"
          fontSize="10"
          fontWeight={600}
          fill="#64748b"
        >
          {resumen.totalCursos === 1 ? 'curso' : 'cursos'}
        </text>
      </svg>

      <ul className="space-y-2.5 flex-1 w-full text-xs">
        {segmentos.map((seg) => {
          const pct =
            resumen.totalCursos > 0
              ? Math.round((seg.cantidad / resumen.totalCursos) * 100)
              : 0;
          return (
            <li
              key={seg.clave}
              className="flex items-center justify-between gap-2 bg-surface px-3 py-2 rounded-xl border border-slate-200/70"
            >
              <span className="flex items-center gap-2 font-medium text-slate-700">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                  aria-hidden="true"
                />
                {seg.etiqueta}
              </span>
              <span className="font-bold text-primary whitespace-nowrap">
                {seg.cantidad} ({pct}%)
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface PropiedadesGraficoRiesgo {
  cursos: ReadonlyArray<CursoTableroInstitucional>;
}

function GraficoBarrasRiesgo({ cursos }: Readonly<PropiedadesGraficoRiesgo>) {
  const maximoRiesgo = Math.max(1, ...cursos.map((c) => c.enRiesgo));
  const altoFila = 34;
  const alto = Math.max(90, cursos.length * altoFila + 16);
  const anchoBarraMax = 220;

  return (
    <div className="overflow-x-auto">
      <svg
        data-testid="grafico-riesgo-cursos"
        role="img"
        aria-label="Gráfico de barras horizontales de estudiantes en riesgo por curso"
        viewBox={`0 0 420 ${alto}`}
        className="w-full min-w-[300px] select-none"
      >
        {cursos.map((curso, indice) => {
          const y = 12 + indice * altoFila;
          const anchoBarra =
            curso.enRiesgo > 0
              ? Math.max(10, (curso.enRiesgo / maximoRiesgo) * anchoBarraMax)
              : 4;
          const etiqueta =
            curso.nombre.length > 15
              ? `${curso.nombre.slice(0, 14)}…`
              : curso.nombre;

          return (
            <g key={curso.cursoId}>
              <text
                x="4"
                y={y + 15}
                fontSize="11.5"
                fontWeight={600}
                fill="#1E3A5F"
              >
                {etiqueta}
              </text>
              <rect
                x="130"
                y={y + 3}
                width={anchoBarraMax}
                height="16"
                rx="6"
                fill="#f1f5f9"
              />
              <rect
                x="130"
                y={y + 3}
                width={anchoBarra}
                height="16"
                rx="6"
                fill={curso.enRiesgo > 0 ? '#e11d48' : '#10b981'}
              />
              <text
                x="360"
                y={y + 15}
                fontSize="11.5"
                fontWeight={700}
                fill={curso.enRiesgo > 0 ? '#be123c' : '#047857'}
              >
                {curso.enRiesgo}{' '}
                {curso.enRiesgo === 1 ? 'est.' : 'est.'}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * Pantalla del Tablero del Administrador (RF-25) con KPIs institucionales, gráficos SVG interactivos y detalle por curso.
 */
export function PantallaTableroAdministrador({
  tableroInicial = TABLERO_DEMO,
  aniosIniciales = ANIOS_DEMO,
  omitirCargaRemota = false,
}: Readonly<PropiedadesPantallaTableroAdministrador> = {}) {
  const [anios, setAnios] = useState<ReadonlyArray<AnioLectivo>>(aniosIniciales);
  const [anioLectivoId, setAnioLectivoId] = useState<string>('');
  const [ordenCursos, setOrdenCursos] =
    useState<CriterioOrdenCursos>('promedio-desc');
  const [tablero, setTablero] = useState<TableroInstitucional>(tableroInicial);
  const [cursoSeleccionadoId, setCursoSeleccionadoId] = useState<string | null>(
    null,
  );
  const [cargando, setCargando] = useState<boolean>(false);
  const [modoDemo, setModoDemo] = useState<boolean>(omitirCargaRemota);
  const [errorFatal, setErrorFatal] = useState<string | null>(null);

  const cargarTablero = useCallback(
    async (anioIdFiltro: string) => {
      if (omitirCargaRemota) {
        return;
      }

      setCargando(true);
      setErrorFatal(null);

      try {
        const datos =
          await servicioTableroAdministradorApi.obtenerTableroInstitucional(
            anioIdFiltro ? { anioLectivoId: anioIdFiltro } : undefined,
          );
        if (esTableroValido(datos)) {
          setTablero(datos);
          setModoDemo(false);
          setCursoSeleccionadoId(null);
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
    [omitirCargaRemota, tableroInicial],
  );

  useEffect(() => {
    if (omitirCargaRemota) {
      return;
    }

    servicioAcademicoConfigApi
      .listarAniosLectivos()
      .then((lista) => {
        if (lista.length > 0) {
          setAnios(lista);
        }
      })
      .catch(() => undefined);

    cargarTablero('').catch(() => undefined);
  }, [cargarTablero, omitirCargaRemota]);

  const resumen = useMemo(() => calcularResumenTablero(tablero), [tablero]);

  const cursosOrdenados = useMemo(
    () => ordenarCursosTablero(tablero.cursos, ordenCursos),
    [tablero.cursos, ordenCursos],
  );

  const cursoSeleccionado = useMemo(
    () =>
      tablero.cursos.find((c) => c.cursoId === cursoSeleccionadoId) ?? null,
    [tablero.cursos, cursoSeleccionadoId],
  );

  const manejarCambioAnio = (nuevoAnioId: string) => {
    setAnioLectivoId(nuevoAnioId);
    cargarTablero(nuevoAnioId).catch(() => undefined);
  };

  return (
    <div
      data-testid="pantalla-tablero-administrador"
      className="space-y-6 motion-reduce:transition-none"
    >
      {/* Cabecera institucional y filtros */}
      <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-accent-light text-accent-dark">
            RF-25 · Supervisión institucional (Solo Administrador)
          </span>
          <h2 className="font-display text-2xl font-bold text-primary">
            Tablero del Administrador
          </h2>
          <p className="text-sm text-slate-600">
            Indicadores consolidados de matrícula, promedio general, asistencia,
            planificaciones ERCA por revisar y desempeño comparado por curso.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
            Año lectivo
            <select
              data-testid="select-anio-tablero"
              value={anioLectivoId}
              onChange={(evento) => manejarCambioAnio(evento.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="">Todos los años lectivos</option>
              {anios.map((anio) => (
                <option key={anio.id} value={anio.id}>
                  {anio.nombre}
                  {anio.activo ? ' (Activo)' : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
            Ordenar cursos
            <select
              data-testid="select-orden-cursos-tablero"
              value={ordenCursos}
              onChange={(evento) =>
                setOrdenCursos(evento.target.value as CriterioOrdenCursos)
              }
              className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="promedio-desc">Mayor promedio</option>
              <option value="promedio-asc">Menor promedio</option>
              <option value="riesgo-desc">Más estudiantes en riesgo</option>
              <option value="nombre">Nombre (A–Z)</option>
            </select>
          </label>

          <button
            type="button"
            data-testid="btn-actualizar-tablero"
            disabled={cargando}
            onClick={() => {
              cargarTablero(anioLectivoId).catch(() => undefined);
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
          data-testid="error-tablero-administrador"
          className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3 text-sm text-rose-800"
        >
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-bold">Acceso restringido al tablero institucional</p>
            <p>{errorFatal}</p>
          </div>
        </div>
      )}

      {modoDemo && !errorFatal && (
        <div
          role="status"
          data-testid="aviso-modo-demo-tablero"
          className="bg-accent-light/70 border border-amber-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-xs sm:text-sm text-primary"
        >
          <Info className="w-4 h-4 text-accent-dark shrink-0" aria-hidden="true" />
          <span>
            Mostrando indicadores de demostración mientras el servicio{' '}
            <code className="font-mono">ms-academico</code> no está conectado en
            esta vista.
          </span>
        </div>
      )}

      {/* 4 Tarjetas KPI institucionales */}
      <section
        aria-label="Indicadores clave institucionales"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <article
          data-testid="kpi-tablero-estudiantes"
          className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-2"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Total estudiantes
            </span>
            <span className="w-9 h-9 rounded-xl bg-accent-light text-accent-dark flex items-center justify-center">
              <Users className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="font-display text-3xl font-bold text-primary">
            {tablero.totalEstudiantes}
          </p>
          <p className="text-xs text-slate-500">
            En {resumen.totalCursos}{' '}
            {resumen.totalCursos === 1 ? 'curso activo' : 'cursos activos'} ·{' '}
            {resumen.totalEnRiesgo} en riesgo ({resumen.porcentajeEnRiesgo}%)
          </p>
        </article>

        <article
          data-testid="kpi-tablero-promedio"
          className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-2"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Promedio general
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="font-display text-3xl font-bold text-primary">
            {tablero.promedioGeneral.toFixed(2)}
          </p>
          <p className="text-xs text-slate-500">
            {tablero.promedioGeneral >= 7
              ? 'Sobre la nota mínima aprobatoria (7.00)'
              : 'Bajo la nota mínima aprobatoria (7.00)'}
          </p>
        </article>

        <article
          data-testid="kpi-tablero-asistencia"
          className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-2"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Asistencia institucional
            </span>
            <span className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="font-display text-3xl font-bold text-primary">
            {tablero.porcentajeAsistencia.toFixed(1)}%
          </p>
          <p className="text-xs text-slate-500">
            Consolidado de asistencia registrada
          </p>
        </article>

        <article
          data-testid="kpi-tablero-planificaciones"
          className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-2"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Planificaciones por revisar
            </span>
            <span
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                tablero.planificacionesPendientes > 0
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              <ClipboardList className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="font-display text-3xl font-bold text-primary">
            {tablero.planificacionesPendientes}
          </p>
          <p className="text-xs text-slate-500">
            {tablero.planificacionesPendientes > 0
              ? 'Pendientes de revisión del Vicerrectorado'
              : 'Todas las planificaciones ERCA revisadas'}
          </p>
        </article>
      </section>

      {tablero.cursos.length === 0 ? (
        <section
          data-testid="aviso-sin-cursos-tablero"
          className="bg-white rounded-2xl p-8 shadow-sm border border-slate-200/80 text-center space-y-2"
        >
          <BarChart3
            className="w-8 h-8 text-slate-400 mx-auto"
            aria-hidden="true"
          />
          <h3 className="font-display text-lg font-bold text-primary">
            Sin cursos registrados en este año lectivo
          </h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Cuando existan cursos con matrículas y calificaciones vigentes, se
            mostrarán aquí los gráficos comparativos y alertas de riesgo.
          </p>
        </section>
      ) : (
        <>
          {/* Gráficos principales: Rendimiento por curso y Distribución */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <section className="xl:col-span-7 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-primary">
                    Rendimiento promedio por curso
                  </h3>
                  <p className="text-xs text-slate-500">
                    Haz clic en una barra para inspeccionar el detalle del curso.
                  </p>
                </div>
                {cursoSeleccionado && (
                  <span
                    data-testid="detalle-curso-seleccionado"
                    className="px-3 py-1 rounded-full text-xs font-semibold bg-surface border border-slate-200 text-primary"
                  >
                    {cursoSeleccionado.nombre}:{' '}
                    {cursoSeleccionado.promedio.toFixed(2)} ·{' '}
                    {cursoSeleccionado.enRiesgo} en riesgo
                  </span>
                )}
              </div>

              <GraficoBarrasPromedio
                cursos={cursosOrdenados}
                cursoSeleccionadoId={cursoSeleccionadoId}
                alSeleccionarCurso={(id) =>
                  setCursoSeleccionadoId((previo) =>
                    previo === id ? null : id,
                  )
                }
              />
            </section>

            <section className="xl:col-span-5 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-5">
              <div>
                <h3 className="font-display text-lg font-bold text-primary">
                  Distribución por nivel de desempeño
                </h3>
                <p className="text-xs text-slate-500">
                  Clasificación de cursos según promedio trimestral acumulado.
                </p>
              </div>

              <GraficoAnilloDistribucion resumen={resumen} />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {resumen.mejorCurso && (
                  <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                      <Award className="w-3.5 h-3.5" aria-hidden="true" />
                      Mejor promedio
                    </div>
                    <p className="text-sm font-bold text-primary">
                      {resumen.mejorCurso.nombre}
                    </p>
                    <p className="text-xs text-emerald-700 font-semibold">
                      {resumen.mejorCurso.promedio.toFixed(2)} / 10
                    </p>
                  </div>
                )}

                {resumen.cursoPrioritario && (
                  <div className="rounded-xl bg-rose-50/80 border border-rose-200 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-rose-800">
                      <AlertTriangle
                        className="w-3.5 h-3.5"
                        aria-hidden="true"
                      />
                      Atención prioritaria
                    </div>
                    <p className="text-sm font-bold text-primary">
                      {resumen.cursoPrioritario.nombre}
                    </p>
                    <p className="text-xs text-rose-700 font-semibold">
                      {resumen.cursoPrioritario.enRiesgo} estudiantes &lt; 7.00
                    </p>
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Gráfico de riesgo + Tabla detallada de cursos */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <section className="xl:col-span-5 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4">
              <div>
                <h3 className="font-display text-lg font-bold text-primary">
                  Estudiantes en riesgo académico (&lt; 7.00)
                </h3>
                <p className="text-xs text-slate-500">
                  Total institucional de casos que requieren refuerzo por curso.
                </p>
              </div>
              <GraficoBarrasRiesgo cursos={cursosOrdenados} />
            </section>

            <section className="xl:col-span-7 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4">
              <div>
                <h3 className="font-display text-lg font-bold text-primary">
                  Consolidado por curso
                </h3>
                <p className="text-xs text-slate-500">
                  Detalle de promedio, estado institucional y casos en riesgo.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table
                  data-testid="tabla-cursos-tablero"
                  className="w-full text-left border-collapse text-sm"
                >
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 pr-3">Curso</th>
                      <th className="py-2.5 px-3">Promedio</th>
                      <th className="py-2.5 px-3">Estado</th>
                      <th className="py-2.5 pl-3 text-right">En riesgo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cursosOrdenados.map((curso) => {
                      const estado = clasificarPromedioCurso(curso.promedio);
                      const meta = METADATOS_ESTADO[estado];
                      const seleccionado = curso.cursoId === cursoSeleccionadoId;
                      return (
                        <tr
                          key={curso.cursoId}
                          onClick={() =>
                            setCursoSeleccionadoId((previo) =>
                              previo === curso.cursoId ? null : curso.cursoId,
                            )
                          }
                          className={`cursor-pointer transition-colors motion-reduce:transition-none ${
                            seleccionado
                              ? 'bg-accent-light/50'
                              : 'hover:bg-surface'
                          }`}
                        >
                          <td className="py-3 pr-3 font-semibold text-primary">
                            {curso.nombre}
                          </td>
                          <td
                            className={`py-3 px-3 font-bold ${meta.claseTexto}`}
                          >
                            {curso.promedio.toFixed(2)}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.claseBadge}`}
                            >
                              {meta.etiqueta}
                            </span>
                          </td>
                          <td className="py-3 pl-3 text-right font-semibold text-slate-700">
                            {curso.enRiesgo}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
