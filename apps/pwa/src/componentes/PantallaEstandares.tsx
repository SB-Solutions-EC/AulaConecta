import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import {
  servicioAcademicoConfigApi,
  type Curso,
  type Materia,
} from '../api/academicoConfigApi';
import { ErrorHttpApi } from '../api/clienteHttp';
import {
  servicioReportesEstandaresApi,
  type CodigoEstandar,
  type ReporteEstandares,
} from '../api/reportesEstandaresApi';

export interface FilaResumenEstandar {
  codigo: CodigoEstandar;
  etiqueta: string;
  rango: string;
  descripcion: string;
  cantidad: number;
  porcentaje: number;
  claseBadge: string;
  claseBarra: string;
}

export interface ResumenPorcentajesEstandares {
  filas: FilaResumenEstandar[];
  totalEstudiantes: number;
  evaluados: number;
  sinNota: number;
  cumplen: number;
  porcentajeCumplen: number;
  enRiesgo: number;
  porcentajeEnRiesgo: number;
}

export interface PropiedadesPantallaEstandares {
  reporteInicial?: ReporteEstandares;
  cursosIniciales?: ReadonlyArray<Curso>;
  materiasIniciales?: ReadonlyArray<Materia>;
  trimestreInicial?: 1 | 2 | 3;
  omitirCargaRemota?: boolean;
}

interface MetadatoEstandar {
  codigo: CodigoEstandar;
  etiqueta: string;
  rango: string;
  descripcion: string;
  claseBadge: string;
  claseBarra: string;
}

const METADATOS_ESTANDARES: ReadonlyArray<MetadatoEstandar> = [
  {
    codigo: 'DA',
    etiqueta: 'Domina los aprendizajes',
    rango: '9.00 – 10.00',
    descripcion: 'Supera con excelencia los aprendizajes requeridos (A+ / A-).',
    claseBadge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    claseBarra: 'bg-emerald-500',
  },
  {
    codigo: 'AA',
    etiqueta: 'Alcanza los aprendizajes',
    rango: '7.00 – 8.99',
    descripcion: 'Alcanza los aprendizajes requeridos en el trimestre (B+ / B-).',
    claseBadge: 'bg-sky-100 text-sky-800 border-sky-200',
    claseBarra: 'bg-sky-500',
  },
  {
    codigo: 'PA',
    etiqueta: 'Próximo a alcanzar',
    rango: '4.01 – 6.99',
    descripcion: 'Requiere acompañamiento y refuerzo académico (C+ / C-).',
    claseBadge: 'bg-amber-100 text-amber-800 border-amber-200',
    claseBarra: 'bg-amber-500',
  },
  {
    codigo: 'NA',
    etiqueta: 'No alcanza los aprendizajes',
    rango: '0.00 – 4.00',
    descripcion: 'Requiere plan de nivelación prioritario (D+ a E-).',
    claseBadge: 'bg-rose-100 text-rose-800 border-rose-200',
    claseBarra: 'bg-rose-500',
  },
];

const CURSOS_DEMO: ReadonlyArray<Curso> = [
  {
    id: 'demo-curso-1',
    anioLectivoId: 'demo-anio-1',
    nivel: '8vo EGB',
    paralelo: 'A',
    version: 1,
  },
  {
    id: 'demo-curso-2',
    anioLectivoId: 'demo-anio-1',
    nivel: '9no EGB',
    paralelo: 'B',
    version: 1,
  },
];

const MATERIAS_DEMO: ReadonlyArray<Materia> = [
  {
    id: 'demo-mat-1',
    codigo: 'MAT',
    nombre: 'Matemática',
    area: 'Ciencias Exactas',
    version: 1,
  },
  {
    id: 'demo-mat-2',
    codigo: 'LEN',
    nombre: 'Lengua y Literatura',
    area: 'Humanidades',
    version: 1,
  },
];

const REPORTE_DEMO: ReporteEstandares = {
  asignacionId: 'demo-curso-1-demo-mat-1',
  trimestre: 1,
  totalEstudiantes: 25,
  distribucion: {
    DA: 9,
    AA: 10,
    PA: 4,
    NA: 2,
  },
};

function calcularPorcentaje(cantidad: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.round((cantidad / total) * 1000) / 10;
}

export function calcularPorcentajesEstandares(
  reporte: ReporteEstandares,
): ResumenPorcentajesEstandares {
  const total = Math.max(0, reporte.totalEstudiantes);
  const { DA, AA, PA, NA } = reporte.distribucion;

  const filas: FilaResumenEstandar[] = METADATOS_ESTANDARES.map((meta) => {
    const cantidad = reporte.distribucion[meta.codigo];
    return {
      ...meta,
      cantidad,
      porcentaje: calcularPorcentaje(cantidad, total),
    };
  });

  const evaluados = DA + AA + PA + NA;
  const cumplen = DA + AA;
  const enRiesgo = PA + NA;

  return {
    filas,
    totalEstudiantes: total,
    evaluados,
    sinNota: Math.max(0, total - evaluados),
    cumplen,
    porcentajeCumplen: calcularPorcentaje(cumplen, total),
    enRiesgo,
    porcentajeEnRiesgo: calcularPorcentaje(enRiesgo, total),
  };
}

export function PantallaEstandares({
  reporteInicial = REPORTE_DEMO,
  cursosIniciales = CURSOS_DEMO,
  materiasIniciales = MATERIAS_DEMO,
  trimestreInicial = 1,
  omitirCargaRemota = false,
}: Readonly<PropiedadesPantallaEstandares>) {
  const [cursos, setCursos] = useState<Curso[]>(() => [...cursosIniciales]);
  const [materias, setMaterias] = useState<Materia[]>(() => [
    ...materiasIniciales,
  ]);
  const [cursoId, setCursoId] = useState<string>(
    () => cursosIniciales[0]?.id ?? '',
  );
  const [materiaId, setMateriaId] = useState<string>(
    () => materiasIniciales[0]?.id ?? '',
  );
  const [trimestre, setTrimestre] = useState<1 | 2 | 3>(trimestreInicial);
  const [reporte, setReporte] = useState<ReporteEstandares>(reporteInicial);

  const [cargando, setCargando] = useState<boolean>(false);
  const [mensajeError, setMensajeError] = useState<string | null>(null);

  const asignacionIdActiva = useMemo(() => {
    if (cursoId && materiaId) {
      return `${cursoId}-${materiaId}`;
    }
    return reporteInicial.asignacionId;
  }, [cursoId, materiaId, reporteInicial.asignacionId]);

  const cargarCatalogos = useCallback(async () => {
    if (omitirCargaRemota) {
      return;
    }
    const [cursosApi, materiasApi] = await Promise.all([
      servicioAcademicoConfigApi.listarCursos().catch(() => []),
      servicioAcademicoConfigApi.listarMaterias().catch(() => []),
    ]);
    if (cursosApi.length > 0) {
      setCursos(cursosApi);
      setCursoId((prev) => prev || cursosApi[0].id);
    }
    if (materiasApi.length > 0) {
      setMaterias(materiasApi);
      setMateriaId((prev) => prev || materiasApi[0].id);
    }
  }, [omitirCargaRemota]);

  const cargarReporte = useCallback(async () => {
    if (omitirCargaRemota || !asignacionIdActiva) {
      return;
    }
    setCargando(true);
    setMensajeError(null);
    try {
      const remoto =
        await servicioReportesEstandaresApi.obtenerReporteEstandares({
          asignacionId: asignacionIdActiva,
          trimestre,
        });
      if (
        remoto &&
        typeof remoto.totalEstudiantes === 'number' &&
        remoto.distribucion
      ) {
        setReporte(remoto);
      }
    } catch (error) {
      if (
        error instanceof ErrorHttpApi &&
        error.estado >= 400 &&
        error.estado < 500
      ) {
        setMensajeError(error.message);
      }
    } finally {
      setCargando(false);
    }
  }, [asignacionIdActiva, omitirCargaRemota, trimestre]);

  useEffect(() => {
    cargarCatalogos().catch(() => undefined);
  }, [cargarCatalogos]);

  useEffect(() => {
    cargarReporte().catch(() => undefined);
  }, [cargarReporte]);

  const resumen = useMemo(
    () => calcularPorcentajesEstandares(reporte),
    [reporte],
  );

  return (
    <section
      data-testid="pantalla-estandares"
      className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-6 lg:p-8 space-y-6"
    >
      {/* Cabecera */}
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="inline-block text-xs font-semibold uppercase tracking-wider text-indigo-700 bg-indigo-50 px-3 py-1 rounded-full mb-2">
            Hoja de estándares · RF-23 · Automática desde calificaciones
          </span>
          <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-indigo-600" aria-hidden="true" />
            Hoja de Estándares DA / AA / PA / NA
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Distribución generada automáticamente a partir de las calificaciones registradas en la materia y curso, sin ingreso manual adicional.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            cargarReporte().catch(() => undefined);
          }}
          disabled={cargando}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors cursor-pointer disabled:opacity-50 self-start lg:self-auto"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${cargando ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Actualizar hoja
        </button>
      </header>

      {/* Selectores */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 rounded-2xl border border-slate-200 p-4">
        <div>
          <label
            htmlFor="select-curso-estandares"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Curso y paralelo
          </label>
          <select
            id="select-curso-estandares"
            data-testid="select-curso-estandares"
            value={cursoId}
            onChange={(e) => setCursoId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
          >
            {cursos.map((curso) => (
              <option key={curso.id} value={curso.id}>
                {curso.nivel} &ldquo;{curso.paralelo}&rdquo;
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="select-materia-estandares"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Asignatura
          </label>
          <select
            id="select-materia-estandares"
            data-testid="select-materia-estandares"
            value={materiaId}
            onChange={(e) => setMateriaId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
          >
            {materias.map((mat) => (
              <option key={mat.id} value={mat.id}>
                {mat.codigo} · {mat.nombre}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="select-trimestre-estandares"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Trimestre
          </label>
          <select
            id="select-trimestre-estandares"
            data-testid="select-trimestre-estandares"
            value={trimestre}
            onChange={(e) => setTrimestre(Number(e.target.value) as 1 | 2 | 3)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
          >
            <option value={1}>Trimestre 1</option>
            <option value={2}>Trimestre 2</option>
            <option value={3}>Trimestre 3</option>
          </select>
        </div>
      </div>

      {mensajeError && (
        <div
          data-testid="aviso-error-estandares"
          role="alert"
          className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex items-center gap-2 font-semibold"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          {mensajeError}
        </div>
      )}

      {resumen.totalEstudiantes === 0 ? (
        <div
          data-testid="sin-datos-estandares"
          className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500"
        >
          No existen estudiantes matriculados o calificaciones registradas en este trimestre.
        </div>
      ) : (
        <>
          {/* 4 tarjetas KPI por estándar */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {resumen.filas.map((fila) => (
              <div
                key={fila.codigo}
                data-testid={`tarjeta-estandar-${fila.codigo}`}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${fila.claseBadge}`}
                  >
                    {fila.codigo}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    {fila.porcentaje.toFixed(1)}%
                  </span>
                </div>
                <p className="text-2xl font-bold text-slate-900">
                  {fila.cantidad}
                </p>
                <p className="text-xs font-medium text-slate-600">
                  {fila.etiqueta}
                </p>
              </div>
            ))}
          </div>

          {/* Barra visual proporcional y resumen consolidado */}
          <div className="space-y-3">
            <div
              data-testid="barra-distribucion-estandares"
              className="h-3.5 w-full rounded-full bg-slate-100 overflow-hidden flex"
              aria-label="Distribución porcentual de estándares"
            >
              {resumen.filas.map((fila) =>
                fila.porcentaje > 0 ? (
                  <div
                    key={fila.codigo}
                    className={fila.claseBarra}
                    style={{ width: `${fila.porcentaje}%` }}
                    title={`${fila.codigo}: ${fila.cantidad} (${fila.porcentaje.toFixed(1)}%)`}
                  />
                ) : null,
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                data-testid="resumen-cumplen-estandar"
                className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-700"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xs font-semibold text-emerald-900">
                      Cumplen estándar (DA + AA)
                    </p>
                    <p className="text-[11px] text-emerald-700">
                      Notas mayores o iguales a 7.00
                    </p>
                  </div>
                </div>
                <span className="text-lg font-bold text-emerald-950">
                  {resumen.cumplen} ({resumen.porcentajeCumplen.toFixed(1)}%)
                </span>
              </div>

              <div
                data-testid="resumen-riesgo-estandar"
                className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <Award
                    className="w-5 h-5 text-amber-700"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xs font-semibold text-amber-900">
                      Requieren refuerzo (PA + NA)
                    </p>
                    <p className="text-[11px] text-amber-700">
                      Notas menores a 7.00
                    </p>
                  </div>
                </div>
                <span className="text-lg font-bold text-amber-950">
                  {resumen.enRiesgo} ({resumen.porcentajeEnRiesgo.toFixed(1)}%)
                </span>
              </div>
            </div>
          </div>

          {/* Tabla oficial */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table
              data-testid="tabla-estandares"
              className="w-full text-left text-xs border-collapse"
            >
              <thead className="bg-slate-50 text-slate-600 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-4 py-3 font-bold">Estándar</th>
                  <th className="px-4 py-3 font-bold">Descripción</th>
                  <th className="px-4 py-3 font-bold">Rango</th>
                  <th className="px-4 py-3 font-bold text-right">Estudiantes</th>
                  <th className="px-4 py-3 font-bold text-right">% del curso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {resumen.filas.map((fila) => (
                  <tr key={fila.codigo} className="bg-white">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full font-bold border ${fila.claseBadge}`}
                      >
                        {fila.codigo} · {fila.etiqueta}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {fila.descripcion}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                      {fila.rango}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-slate-900">
                      {fila.cantidad}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-700">
                      {fila.porcentaje.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 font-bold text-slate-900 border-t border-slate-200">
                <tr>
                  <td colSpan={3} className="px-4 py-3">
                    Total estudiantes evaluados ({resumen.evaluados} de{' '}
                    {resumen.totalEstudiantes}
                    {resumen.sinNota > 0
                      ? ` · ${resumen.sinNota} sin nota`
                      : ''}
                    )
                  </td>
                  <td className="px-4 py-3 text-right">
                    {resumen.totalEstudiantes}
                  </td>
                  <td className="px-4 py-3 text-right">100.0%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
