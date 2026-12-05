import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart2,
  BookOpen,
  Info,
  RefreshCw,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  NIVELES_LOGRO,
  calcularValoracionLogros,
  type EstudianteValoracion,
  type NivelLogro,
} from '@aulaconecta/calculo-notas';
import {
  servicioAcademicoConfigApi,
  type Curso,
  type Materia,
} from '../api/academicoConfigApi';
import { ErrorHttpApi } from '../api/clienteHttp';
import {
  servicioValoracionLogrosApi,
  type ReporteValoracionLogros,
} from '../api/valoracionLogrosApi';

export interface PropiedadesPantallaValoracionLogros {
  reporteInicial?: ReporteValoracionLogros;
  cursosIniciales?: ReadonlyArray<Curso>;
  materiasIniciales?: ReadonlyArray<Materia>;
  trimestreInicial?: 1 | 2 | 3;
  omitirCargaRemota?: boolean;
}

interface MetadatoNivel {
  codigo: NivelLogro;
  etiqueta: string;
  rango: string;
  claseBadge: string;
  claseBarra: string;
}

const METADATOS_NIVELES: Record<NivelLogro, MetadatoNivel> = {
  DOMINAN: {
    codigo: 'DOMINAN',
    etiqueta: 'Dominan los aprendizajes',
    rango: '9.00 – 10.00',
    claseBadge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    claseBarra: 'bg-emerald-500',
  },
  ALCANZAN: {
    codigo: 'ALCANZAN',
    etiqueta: 'Alcanzan los aprendizajes',
    rango: '7.00 – 8.99',
    claseBadge: 'bg-sky-100 text-sky-800 border-sky-200',
    claseBarra: 'bg-sky-500',
  },
  INICIADO: {
    codigo: 'INICIADO',
    etiqueta: 'Iniciado (requiere apoyo)',
    rango: '4.01 – 6.99',
    claseBadge: 'bg-amber-100 text-amber-800 border-amber-200',
    claseBarra: 'bg-amber-500',
  },
  NO_INICIADO: {
    codigo: 'NO_INICIADO',
    etiqueta: 'No iniciado',
    rango: '0.00 – 4.00',
    claseBadge: 'bg-rose-100 text-rose-800 border-rose-200',
    claseBarra: 'bg-rose-500',
  },
  RETIRADOS_O_SIN_NOTA: {
    codigo: 'RETIRADOS_O_SIN_NOTA',
    etiqueta: 'Retirados o sin nota',
    rango: 'Sin calificación',
    claseBadge: 'bg-slate-100 text-slate-700 border-slate-200',
    claseBarra: 'bg-slate-400',
  },
};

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

const ESTUDIANTES_DEMO: ReadonlyArray<EstudianteValoracion> = [
  { notaFinal: 9.8, requiereRefuerzo: false },
  { notaFinal: 9.5, requiereRefuerzo: false },
  { notaFinal: 9.25, requiereRefuerzo: false },
  { notaFinal: 9.1, requiereRefuerzo: false },
  { notaFinal: 9.0, requiereRefuerzo: false },
  { notaFinal: 8.6, requiereRefuerzo: false },
  { notaFinal: 8.4, requiereRefuerzo: false },
  { notaFinal: 8.1, requiereRefuerzo: false },
  { notaFinal: 7.9, requiereRefuerzo: false },
  { notaFinal: 7.5, requiereRefuerzo: false },
  { notaFinal: 7.2, requiereRefuerzo: false },
  { notaFinal: 6.5, requiereRefuerzo: true },
  { notaFinal: 5.8, requiereRefuerzo: true },
  { notaFinal: 3.6, requiereRefuerzo: true },
  { notaFinal: null, requiereRefuerzo: false },
];

function construirReporteDemo(): ReporteValoracionLogros {
  const calc = calcularValoracionLogros(ESTUDIANTES_DEMO);
  return {
    asignacionId: 'demo-curso-1-demo-mat-1',
    trimestre: 1,
    niveles: calc.niveles,
    total: calc.total,
    promedioCurso: calc.promedio,
    conRefuerzo: calc.refuerzo,
    aprobados: calc.niveles.DOMINAN.cantidad + calc.niveles.ALCANZAN.cantidad,
    enRiesgo: calc.niveles.INICIADO.cantidad + calc.niveles.NO_INICIADO.cantidad,
    sinDatos: calc.sinDatos,
  };
}

const REPORTE_DEMO: ReporteValoracionLogros = construirReporteDemo();

export function PantallaValoracionLogros({
  reporteInicial = REPORTE_DEMO,
  cursosIniciales = CURSOS_DEMO,
  materiasIniciales = MATERIAS_DEMO,
  trimestreInicial = 1,
  omitirCargaRemota = false,
}: Readonly<PropiedadesPantallaValoracionLogros>) {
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
  const [reporte, setReporte] =
    useState<ReporteValoracionLogros>(reporteInicial);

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

  const cargarValoracion = useCallback(async () => {
    if (omitirCargaRemota || !asignacionIdActiva) {
      return;
    }
    setCargando(true);
    setMensajeError(null);
    try {
      const remoto = await servicioValoracionLogrosApi.obtenerValoracionLogros(
        {
          asignacionId: asignacionIdActiva,
          trimestre,
        },
      );
      if (remoto && typeof remoto.total === 'number' && remoto.niveles) {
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
    cargarValoracion().catch(() => undefined);
  }, [cargarValoracion]);

  return (
    <section
      data-testid="pantalla-valoracion-logros"
      className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-6 lg:p-8 space-y-6"
    >
      {/* Cabecera */}
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="inline-block text-xs font-semibold uppercase tracking-wider text-indigo-700 bg-indigo-50 px-3 py-1 rounded-full mb-2">
            Valoración de logros · RF-24 · Consolidado para junta de curso
          </span>
          <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Award className="w-6 h-6 text-indigo-600" aria-hidden="true" />
            Valoración de Logros por Asignatura
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Distribución por nivel de logro (Dominan, Alcanzan, Iniciado, No iniciado y Retirados o sin nota), refuerzo académico y promedio del curso.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            cargarValoracion().catch(() => undefined);
          }}
          disabled={cargando}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors cursor-pointer disabled:opacity-50 self-start lg:self-auto"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${cargando ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Actualizar reporte
        </button>
      </header>

      {/* Selectores */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 rounded-2xl border border-slate-200 p-4">
        <div>
          <label
            htmlFor="select-curso-valoracion"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Curso y paralelo
          </label>
          <select
            id="select-curso-valoracion"
            data-testid="select-curso-valoracion"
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
            htmlFor="select-materia-valoracion"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Asignatura
          </label>
          <select
            id="select-materia-valoracion"
            data-testid="select-materia-valoracion"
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
            htmlFor="select-trimestre-valoracion"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Trimestre
          </label>
          <select
            id="select-trimestre-valoracion"
            data-testid="select-trimestre-valoracion"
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
          data-testid="aviso-error-valoracion"
          role="alert"
          className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex items-center gap-2 font-semibold"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          {mensajeError}
        </div>
      )}

      {/* 4 tarjetas KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div
          data-testid="kpi-valoracion-total"
          className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-1"
        >
          <p className="text-xs text-slate-500 flex items-center gap-1">
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            Total matriculados
          </p>
          <p className="text-2xl font-bold text-slate-900">{reporte.total}</p>
        </div>

        <div
          data-testid="kpi-valoracion-promedio"
          className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 space-y-1"
        >
          <p className="text-xs text-indigo-700 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
            Promedio asignatura
          </p>
          <p className="text-2xl font-bold text-indigo-950">
            {reporte.promedioCurso !== null
              ? reporte.promedioCurso.toFixed(2)
              : '—'}
          </p>
        </div>

        <div
          data-testid="kpi-valoracion-refuerzo"
          className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-1"
        >
          <p className="text-xs text-amber-800 flex items-center gap-1">
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            En refuerzo académico
          </p>
          <p className="text-2xl font-bold text-amber-950">
            {reporte.conRefuerzo}
          </p>
        </div>

        <div
          data-testid="kpi-valoracion-aprobados"
          className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-1"
        >
          <p className="text-xs text-emerald-800 flex items-center gap-1">
            <BarChart2 className="w-3.5 h-3.5" aria-hidden="true" />
            Aprobados / En riesgo
          </p>
          <p className="text-2xl font-bold text-emerald-950">
            {reporte.aprobados}{' '}
            <span className="text-sm font-semibold text-rose-700">
              / {reporte.enRiesgo}
            </span>
          </p>
        </div>
      </div>

      {/* Aviso de trimestre sin notas (RF-24) */}
      {reporte.sinDatos && (
        <div
          data-testid="aviso-sin-datos-valoracion"
          role="status"
          className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900 flex items-center gap-2 font-semibold"
        >
          <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
          No existen calificaciones finales registradas en este trimestre para calcular la valoración de logros.
        </div>
      )}

      {/* Barra visual proporcional */}
      <div
        data-testid="barra-valoracion-logros"
        className="h-3.5 w-full rounded-full bg-slate-100 overflow-hidden flex"
        aria-label="Distribución proporcional por nivel de logro"
      >
        {NIVELES_LOGRO.map((codigo) => {
          const datos = reporte.niveles[codigo];
          const meta = METADATOS_NIVELES[codigo];
          return datos.porcentaje > 0 ? (
            <div
              key={codigo}
              className={meta.claseBarra}
              style={{ width: `${datos.porcentaje}%` }}
              title={`${meta.etiqueta}: ${datos.cantidad} (${datos.porcentaje}%)`}
            />
          ) : null;
        })}
      </div>

      {/* Tarjetas y tabla oficial de los 5 niveles */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200">
        <table
          data-testid="tabla-valoracion-logros"
          className="w-full text-left text-xs border-collapse"
        >
          <thead className="bg-slate-50 text-slate-600 uppercase tracking-wider text-[11px]">
            <tr>
              <th className="px-4 py-3 font-bold">Nivel de logro</th>
              <th className="px-4 py-3 font-bold">Rango de nota</th>
              <th className="px-4 py-3 font-bold text-right">Cantidad</th>
              <th className="px-4 py-3 font-bold text-right">Porcentaje</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {NIVELES_LOGRO.map((codigo) => {
              const meta = METADATOS_NIVELES[codigo];
              const datos = reporte.niveles[codigo];
              return (
                <tr
                  key={codigo}
                  data-testid={`nivel-logro-${codigo}`}
                  className="bg-white"
                >
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full font-bold border ${meta.claseBadge}`}
                    >
                      {meta.etiqueta}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                    {meta.rango}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900">
                    {datos.cantidad}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-700">
                    {datos.porcentaje}%
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="bg-slate-50 font-bold text-slate-900 border-t border-slate-200">
            <tr>
              <td className="px-4 py-3">
                Total matriculados · Refuerzo: {reporte.conRefuerzo}
              </td>
              <td className="px-4 py-3 font-mono">
                Promedio:{' '}
                {reporte.promedioCurso !== null
                  ? reporte.promedioCurso.toFixed(2)
                  : '—'}
              </td>
              <td className="px-4 py-3 text-right">{reporte.total}</td>
              <td className="px-4 py-3 text-right">
                {reporte.total > 0 ? '100%' : '0%'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
