import {
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { servicioAcademicoConfigApi } from '../api/academicoConfigApi';
import { calificarTareasApi } from '../api/calificarTareasApi';
import { ErrorHttpApi } from '../api/clienteHttp';
import {
  servicioImportacionCalificacionesApi,
  TAMANO_MAXIMO_EXCEL_BYTES,
  type FilaImportacionCalificacion,
  type ResultadoImportacionCalificaciones,
  type ServicioImportacionCalificacionesApi,
} from '../api/importacionCalificacionesApi';

export interface ClaseDocente {
  asignacionId: string;
  nombre: string;
}

export interface PropiedadesPantallaImportadorCalificaciones {
  servicioImportacion?: Pick<
    ServicioImportacionCalificacionesApi,
    'importarCalificaciones' | 'exportarCalificaciones'
  >;
  /** Clases del docente en el año lectivo activo. */
  cargarClases?: () => Promise<ClaseDocente[]>;
}

async function cargarClasesDelDocente(): Promise<ClaseDocente[]> {
  const [anios, cursos, materias, asignaciones] = await Promise.all([
    servicioAcademicoConfigApi.listarAniosLectivos(),
    servicioAcademicoConfigApi.listarCursos(),
    servicioAcademicoConfigApi.listarMaterias(),
    calificarTareasApi.asignaciones(),
  ]);
  const activo = anios.find((a) => a.activo) ?? anios[0];
  return asignaciones.flatMap((asignacion) => {
    const curso = cursos.find(
      (c) => c.id === asignacion.cursoId && c.anioLectivoId === activo?.id,
    );
    const materia = materias.find((m) => m.id === asignacion.materiaId);
    return curso && materia
      ? [
          {
            asignacionId: asignacion.id,
            nombre: `${curso.nivel} ${curso.paralelo} · ${materia.nombre}`,
          },
        ]
      : [];
  });
}

/**
 * Valida extensión y tamaño del libro Excel (.xlsx) antes de enviarlo al servidor.
 */
export function validarArchivoCalificaciones(archivo: File): string | null {
  if (!archivo.name.toLowerCase().endsWith('.xlsx')) {
    return 'Solo se admiten archivos Excel con extensión .xlsx.';
  }
  if (archivo.size === 0) {
    return 'El archivo seleccionado está vacío.';
  }
  if (archivo.size > TAMANO_MAXIMO_EXCEL_BYTES) {
    return 'El archivo supera el límite máximo permitido de 2 MB.';
  }
  return null;
}

function extraerMensajeError(error: unknown, respaldo: string): string {
  if (error instanceof ErrorHttpApi) {
    return error.message || `${respaldo} (${error.codigo})`;
  }
  return respaldo;
}

function descargarBlobEnNavegador(blob: Blob, nombreArchivo: string): void {
  if (
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return;
  }
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombreArchivo;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL?.(url);
}

function FilaVistaPrevia({
  fila,
}: Readonly<{ fila: FilaImportacionCalificacion }>) {
  const fondo = fila.error
    ? 'bg-rose-50/60'
    : fila.advertencia
      ? 'bg-amber-50/60'
      : undefined;
  return (
    <tr className={fondo}>
      <td className="py-2.5 pr-2 font-mono text-slate-500">{fila.fila}</td>
      <td className="py-2.5 px-2 font-semibold text-primary">
        {fila.estudiante ?? fila.nombreHoja}
        {fila.estudiante && fila.advertencia && (
          <span className="block text-xs font-normal text-slate-500">
            En el libro: {fila.nombreHoja}
          </span>
        )}
      </td>
      <td className="py-2.5 px-2">{fila.notaAnterior?.toFixed(2) ?? '—'}</td>
      <td className="py-2.5 px-2 font-bold text-primary">
        {fila.notaFinal?.toFixed(2) ?? '—'}
      </td>
      <td className="py-2.5 pl-2 text-xs font-medium">
        {fila.error ? (
          <span className="text-rose-800">{fila.error}</span>
        ) : fila.advertencia ? (
          <span className="text-amber-800">{fila.advertencia}</span>
        ) : (
          <span className="text-emerald-700">{fila.cualitativo}</span>
        )}
      </td>
    </tr>
  );
}

/**
 * Pantalla de importación masiva (RF-27) y exportación segura a Excel (RF-26) de calificaciones con vista previa.
 */
export function PantallaImportadorCalificaciones({
  servicioImportacion = servicioImportacionCalificacionesApi,
  cargarClases = cargarClasesDelDocente,
}: Readonly<PropiedadesPantallaImportadorCalificaciones> = {}) {
  const [clases, setClases] = useState<ReadonlyArray<ClaseDocente> | null>(null);
  const [asignacionId, setAsignacionId] = useState<string>('');
  const [trimestre, setTrimestre] = useState<1 | 2 | 3>(1);
  const [hoja, setHoja] = useState<string>('');
  const [hojas, setHojas] = useState<ReadonlyArray<string>>([]);

  const [archivoSeleccionado, setArchivoSeleccionado] = useState<File | null>(
    null,
  );
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);
  const [vistaPrevia, setVistaPrevia] =
    useState<ResultadoImportacionCalificaciones | null>(null);
  const [cargandoPrevia, setCargandoPrevia] = useState<boolean>(false);

  const [enviando, setEnviando] = useState<boolean>(false);
  const [exportando, setExportando] = useState<boolean>(false);
  const [errorOperacion, setErrorOperacion] = useState<string | null>(null);
  const [mensajeExitoExportacion, setMensajeExitoExportacion] = useState<
    string | null
  >(null);
  const [resultadoImportacion, setResultadoImportacion] =
    useState<ResultadoImportacionCalificaciones | null>(null);

  useEffect(() => {
    let vigente = true;
    cargarClases()
      .then((cargadas) => {
        if (vigente) {
          setClases(cargadas);
          setAsignacionId(cargadas[0]?.asignacionId ?? '');
        }
      })
      .catch((error: unknown) => {
        if (vigente) {
          setClases([]);
          setErrorOperacion(
            extraerMensajeError(error, 'No se pudieron cargar tus clases.'),
          );
        }
      });
    return () => {
      vigente = false;
    };
  }, [cargarClases]);

  // La vista previa la calcula el servidor: se repite al cambiar de archivo, hoja, clase o trimestre
  useEffect(() => {
    setVistaPrevia(null);
    if (!archivoSeleccionado || !asignacionId) {
      return undefined;
    }
    let vigente = true;
    setCargandoPrevia(true);
    setErrorOperacion(null);
    servicioImportacion
      .importarCalificaciones(asignacionId, trimestre, archivoSeleccionado, {
        hoja: hoja || undefined,
        soloRevisar: true,
      })
      .then((respuesta) => {
        if (vigente) {
          setHojas(respuesta.hojas);
          setVistaPrevia(respuesta);
        }
      })
      .catch((error: unknown) => {
        if (vigente) {
          setErrorOperacion(
            extraerMensajeError(error, 'No se pudo revisar el libro.'),
          );
        }
      })
      .finally(() => {
        if (vigente) {
          setCargandoPrevia(false);
        }
      });
    return () => {
      vigente = false;
      setCargandoPrevia(false);
    };
  }, [archivoSeleccionado, asignacionId, trimestre, hoja, servicioImportacion]);

  const porGuardar = vistaPrevia
    ? vistaPrevia.importados + vistaPrevia.actualizados
    : 0;

  const limpiarSeleccion = () => {
    setArchivoSeleccionado(null);
    setErrorArchivo(null);
    setHojas([]);
    setHoja('');
    setResultadoImportacion(null);
    setErrorOperacion(null);
  };

  const manejarSeleccionArchivo = (evento: ChangeEvent<HTMLInputElement>) => {
    const archivo = evento.target.files?.[0] ?? null;
    limpiarSeleccion();
    setMensajeExitoExportacion(null);
    if (!archivo) {
      return;
    }
    const errorValidacion = validarArchivoCalificaciones(archivo);
    if (errorValidacion) {
      setErrorArchivo(errorValidacion);
      return;
    }
    setArchivoSeleccionado(archivo);
  };

  const manejarConfirmarImportacion = async (evento: FormEvent) => {
    evento.preventDefault();
    if (!archivoSeleccionado || porGuardar === 0) {
      return;
    }

    setEnviando(true);
    setErrorOperacion(null);
    setResultadoImportacion(null);
    try {
      const respuesta = await servicioImportacion.importarCalificaciones(
        asignacionId,
        trimestre,
        archivoSeleccionado,
        { hoja: hoja || undefined },
      );
      setResultadoImportacion(respuesta);
      setVistaPrevia(null);
    } catch (error) {
      setErrorOperacion(
        extraerMensajeError(
          error,
          'No se pudo procesar la importación de calificaciones.',
        ),
      );
    } finally {
      setEnviando(false);
    }
  };

  const manejarExportar = async () => {
    setExportando(true);
    setErrorOperacion(null);
    setMensajeExitoExportacion(null);
    try {
      const { blob, nombreArchivo } =
        await servicioImportacion.exportarCalificaciones(asignacionId, trimestre);
      descargarBlobEnNavegador(blob, nombreArchivo);
      setMensajeExitoExportacion(
        `Libro exportado correctamente: ${nombreArchivo}.`,
      );
    } catch (error) {
      setErrorOperacion(
        extraerMensajeError(
          error,
          'No se pudo exportar las calificaciones a Excel.',
        ),
      );
    } finally {
      setExportando(false);
    }
  };

  return (
    <div
      data-testid="pantalla-importador-calificaciones"
      className="space-y-6 motion-reduce:transition-none"
    >
      {/* Cabecera y selección de asignación / trimestre */}
      <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-accent-light text-accent-dark">
              Excel (.xlsx)
            </span>
            <h2 className="font-display text-2xl font-bold text-primary">
              Importador de calificaciones con vista previa
            </h2>
            <p className="text-sm text-slate-600">
              Verifica en pantalla las notas del libro Excel (.xlsx) antes de
              confirmar la carga oficial y descarga respaldos seguros sin
              fórmulas.
            </p>
          </div>

          <button
            type="button"
            data-testid="btn-exportar-calificaciones"
            disabled={exportando || !asignacionId}
            onClick={() => {
              manejarExportar().catch(() => undefined);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-dark disabled:opacity-60 text-white text-sm font-semibold transition-colors motion-reduce:transition-none cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            {exportando ? 'Exportando…' : 'Exportar notas (.xlsx)'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 sm:col-span-2">
            Clase
            <select
              data-testid="select-asignacion-import-calif"
              value={asignacionId}
              onChange={(evento) => {
                setAsignacionId(evento.target.value);
                setResultadoImportacion(null);
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
            >
              {(clases ?? []).map((clase) => (
                <option key={clase.asignacionId} value={clase.asignacionId}>
                  {clase.nombre}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
            Trimestre
            <select
              data-testid="select-trimestre-import-calif"
              value={trimestre}
              onChange={(evento) =>
                setTrimestre(Number(evento.target.value) as 1 | 2 | 3)
              }
              className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value={1}>Trimestre 1</option>
              <option value={2}>Trimestre 2</option>
              <option value={3}>Trimestre 3</option>
            </select>
          </label>
        </div>

        {clases?.length === 0 && (
          <p data-testid="sin-clases-import-calif" className="text-sm text-slate-600">
            No tienes clases asignadas en el año lectivo activo. Las notas las
            importa el docente de cada materia.
          </p>
        )}

        {hojas.length > 1 && (
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
            Hoja del libro
            <select
              data-testid="select-hoja-import-calif"
              value={hoja}
              onChange={(evento) => {
                setHoja(evento.target.value);
                setResultadoImportacion(null);
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="">Elige la hoja de este curso…</option>
              {hojas.map((nombre) => (
                <option key={nombre} value={nombre}>
                  {nombre}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      {mensajeExitoExportacion && (
        <div
          role="status"
          data-testid="exito-exportacion-calificaciones"
          className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center gap-3 text-sm text-emerald-800"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>{mensajeExitoExportacion}</span>
        </div>
      )}

      {errorOperacion && (
        <div
          role="alert"
          data-testid="error-operacion-calificaciones"
          className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3 text-sm text-rose-800"
        >
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorOperacion}</span>
        </div>
      )}

      {/* Carga de archivo y vista previa */}
      <form
        onSubmit={manejarConfirmarImportacion}
        className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-primary">
              Archivo Excel (.xlsx) de calificaciones
            </h3>
            <p className="text-xs text-slate-500">
              El libro oficial del colegio, sin cambios: una hoja por curso,
              con los estudiantes por nombre (máx. 2 MB).
            </p>
          </div>
          {archivoSeleccionado && (
            <button
              type="button"
              data-testid="btn-limpiar-importacion-calif"
              onClick={limpiarSeleccion}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface text-slate-700 border border-slate-200 hover:bg-slate-200/60 transition-colors motion-reduce:transition-none cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Limpiar selección
            </button>
          )}
        </div>

        <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-slate-300 bg-surface/60 hover:border-accent transition-colors motion-reduce:transition-none cursor-pointer text-center">
          <FileSpreadsheet
            className="w-8 h-8 text-accent-dark"
            aria-hidden="true"
          />
          <span className="text-sm font-semibold text-primary">
            Seleccionar libro .xlsx de calificaciones
          </span>
          <span className="text-xs text-slate-500">
            Solo formato .xlsx · Se revisa antes de guardar
          </span>
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            data-testid="input-archivo-calificaciones"
            onChange={manejarSeleccionArchivo}
            className="sr-only"
          />
        </label>

        {errorArchivo && (
          <div
            role="alert"
            data-testid="error-archivo-calificaciones"
            className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-center gap-2 text-xs sm:text-sm text-rose-800"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{errorArchivo}</span>
          </div>
        )}

        {archivoSeleccionado && (
          <div
            data-testid="archivo-seleccionado-calificaciones"
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-accent-light/60 border border-amber-200 text-xs sm:text-sm text-primary"
          >
            <span className="font-semibold">{archivoSeleccionado.name}</span>
            <span className="text-slate-600">
              {(archivoSeleccionado.size / 1024).toFixed(1)} KB
            </span>
          </div>
        )}

        {cargandoPrevia && (
          <p className="text-xs text-slate-500">Revisando el libro…</p>
        )}

        {vistaPrevia && vistaPrevia.filas.length > 0 && (
          <div data-testid="vista-previa-calificaciones" className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-surface p-3 border border-slate-200/70">
                <p className="text-xs text-slate-500 font-semibold">Estudiantes</p>
                <p className="font-display text-xl font-bold text-primary">
                  {vistaPrevia.totalFilas}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-3 border border-emerald-200">
                <p className="text-xs text-emerald-700 font-semibold">Por guardar</p>
                <p className="font-display text-xl font-bold text-emerald-800">
                  {porGuardar}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 p-3 border border-amber-200">
                <p className="text-xs text-amber-800 font-semibold">Con aviso</p>
                <p className="font-display text-xl font-bold text-amber-900">
                  {vistaPrevia.filas.filter((f) => f.advertencia).length}
                </p>
              </div>
              <div className="rounded-xl bg-rose-50 p-3 border border-rose-200">
                <p className="text-xs text-rose-800 font-semibold">No entran</p>
                <p className="font-display text-xl font-bold text-rose-900">
                  {vistaPrevia.errores.length}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-2">Fila</th>
                    <th className="py-2 px-2">Estudiante</th>
                    <th className="py-2 px-2">Anterior</th>
                    <th className="py-2 px-2">Final</th>
                    <th className="py-2 pl-2">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {vistaPrevia.filas.map((fila) => (
                    <FilaVistaPrevia key={fila.fila} fila={fila} />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <button
            type="submit"
            data-testid="btn-confirmar-importacion-calif"
            disabled={porGuardar === 0 || enviando}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-dark disabled:opacity-50 text-white text-sm font-semibold transition-colors motion-reduce:transition-none cursor-pointer"
          >
            <FileUp className="w-4 h-4" aria-hidden="true" />
            {enviando ? 'Importando…' : 'Confirmar importación'}
          </button>
        </div>
      </form>

      {resultadoImportacion && (
        <section
          data-testid="resultado-importacion-calificaciones"
          className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2
              className="w-5 h-5 text-emerald-600"
              aria-hidden="true"
            />
            <h3 className="font-display text-lg font-bold text-primary">
              Resultado de la importación de calificaciones
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div className="rounded-xl bg-surface p-4 border border-slate-200/70">
              <p className="text-xs text-slate-500 font-semibold">
                Total procesado
              </p>
              <p className="font-display text-2xl font-bold text-primary">
                {resultadoImportacion.totalFilas}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-4 border border-emerald-200">
              <p className="text-xs text-emerald-700 font-semibold">
                Calificaciones guardadas
              </p>
              <p className="font-display text-2xl font-bold text-emerald-800">
                {resultadoImportacion.importados +
                  resultadoImportacion.actualizados}
              </p>
            </div>
            <div className="rounded-xl bg-rose-50 p-4 border border-rose-200">
              <p className="text-xs text-rose-700 font-semibold">
                Filas con error
              </p>
              <p className="font-display text-2xl font-bold text-rose-800">
                {resultadoImportacion.errores.length}
              </p>
            </div>
          </div>

          {resultadoImportacion.errores.length > 0 && (
            <ul
              data-testid="errores-importacion-calificaciones"
              className="space-y-2 text-xs sm:text-sm"
            >
              {resultadoImportacion.errores.map((err) => (
                <li
                  key={`${err.fila}-${err.mensaje}`}
                  className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800"
                >
                  <strong>Fila {err.fila}:</strong> {err.mensaje}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
