import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  calcularCalificacionInmediata,
  type EstandarLogro,
} from '@aulaconecta/calculo-notas';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import {
  servicioAcademicoConfigApi,
  type Curso,
  type Materia,
  type ServicioAcademicoConfigApi,
} from '../api/academicoConfigApi';
import { ErrorHttpApi } from '../api/clienteHttp';
import {
  MAX_FILAS_EXCEL,
  servicioImportacionCalificacionesApi,
  TAMANO_MAXIMO_EXCEL_BYTES,
  type ResultadoImportacionCalificaciones,
  type ServicioImportacionCalificacionesApi,
} from '../api/importacionCalificacionesApi';

export interface FilaVistaPreviaCalificacion {
  fila: number;
  estudiante: string;
  bloque1Texto: string;
  bloque2Texto: string;
  refuerzoTexto: string;
  proyectoTexto: string;
  examenTexto: string;
  notaFinal: number | null;
  cualitativo: string | null;
  estandar: EstandarLogro | null;
  advertencia?: string;
}

export interface ResumenVistaPreviaCalificaciones {
  total: number;
  validas: number;
  conAdvertencia: number;
  promedioEstimado: number | null;
}

export interface PropiedadesPantallaImportadorCalificaciones {
  servicioImportacion?: Pick<
    ServicioImportacionCalificacionesApi,
    'importarCalificaciones' | 'exportarCalificaciones'
  >;
  servicioAcademico?: Pick<
    ServicioAcademicoConfigApi,
    'listarCursos' | 'listarMaterias'
  >;
  previsualizarArchivo?: (
    archivo: File,
  ) => Promise<FilaVistaPreviaCalificacion[]>;
  omitirCargaRemota?: boolean;
}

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
    area: 'Comunicación',
    version: 1,
  },
];

const PREFIJOS_FORMULA = ['=', '+', '-', '@', '\t', '\r', '＝'];

const CLASE_BADGE_ESTANDAR: Record<EstandarLogro, string> = {
  DA: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  AA: 'bg-sky-100 text-sky-800 border-sky-200',
  PA: 'bg-amber-100 text-amber-800 border-amber-200',
  NA: 'bg-rose-100 text-rose-800 border-rose-200',
};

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

/**
 * Interpreta una celda de calificación (acepta coma o punto decimal e INCOMPLETA/vacío como null).
 */
export function parsearValorNota(texto: string): {
  valor: number | null;
  invalido: boolean;
} {
  const limpio = texto.trim();
  if (!limpio || limpio.toUpperCase() === 'INCOMPLETA') {
    return { valor: null, invalido: false };
  }
  const normalizado = limpio.replace(',', '.');
  const numero = Number(normalizado);
  if (!Number.isFinite(numero) || numero < 0 || numero > 10) {
    return { valor: null, invalido: true };
  }
  return { valor: numero, invalido: false };
}

function tienePrefijoFormula(texto: string): boolean {
  const recortado = texto.trimStart();
  if (!recortado) {
    return false;
  }
  return (
    PREFIJOS_FORMULA.some((prefijo) => texto.startsWith(prefijo)) ||
    PREFIJOS_FORMULA.some((prefijo) => recortado.startsWith(prefijo))
  );
}

/**
 * Evalúa una fila extraída de Excel y calcula su nota final estimada y posibles advertencias.
 */
export function evaluarFilaCalificacion(
  fila: number,
  columnas: ReadonlyArray<string>,
): FilaVistaPreviaCalificacion {
  const estudiante = (columnas[0] ?? '').trim();
  const bloque1Texto = (columnas[1] ?? '').trim();
  const bloque2Texto = (columnas[2] ?? '').trim();
  const refuerzoTexto = (columnas[3] ?? '').trim();
  const proyectoTexto = (columnas[4] ?? '').trim();
  const examenTexto = (columnas[5] ?? '').trim();

  const b1 = parsearValorNota(bloque1Texto);
  const b2 = parsearValorNota(bloque2Texto);
  const ref = parsearValorNota(refuerzoTexto);
  const proy = parsearValorNota(proyectoTexto);
  const exa = parsearValorNota(examenTexto);

  const calculo =
    !b1.invalido &&
    !b2.invalido &&
    !ref.invalido &&
    !proy.invalido &&
    !exa.invalido
      ? calcularCalificacionInmediata({
          aportesBloque1: [b1.valor],
          aportesBloque2: [b2.valor],
          refuerzo: ref.valor,
          notaProyecto: proy.valor,
          notaExamen: exa.valor,
        })
      : null;

  let advertencia: string | undefined;
  if (!estudiante) {
    advertencia = 'Falta el nombre o código del estudiante.';
  } else if (tienePrefijoFormula(columnas[0] ?? '')) {
    advertencia =
      'El identificador inicia con prefijo de fórmula (=, +, -, @); será sanitizado.';
  } else if (
    b1.invalido ||
    b2.invalido ||
    ref.invalido ||
    proy.invalido ||
    exa.invalido
  ) {
    advertencia = 'Contiene una calificación fuera de rango (0.00 a 10.00).';
  } else if (calculo?.notaFinal === null) {
    advertencia = 'Calificación incompleta: faltan componentes obligatorios.';
  }

  return {
    fila,
    estudiante,
    bloque1Texto,
    bloque2Texto,
    refuerzoTexto,
    proyectoTexto,
    examenTexto,
    notaFinal: calculo?.notaFinal ?? null,
    cualitativo: calculo?.cualitativo ?? null,
    estandar: calculo?.estandar ?? null,
    advertencia,
  };
}

/**
 * Resume totales y promedio estimado de las filas en vista previa.
 */
export function calcularResumenVistaPrevia(
  filas: ReadonlyArray<FilaVistaPreviaCalificacion>,
): ResumenVistaPreviaCalificaciones {
  let validas = 0;
  let sumaNotas = 0;
  let conNota = 0;

  for (const fila of filas) {
    if (!fila.advertencia) {
      validas += 1;
    }
    if (fila.notaFinal !== null) {
      sumaNotas += fila.notaFinal;
      conNota += 1;
    }
  }

  return {
    total: filas.length,
    validas,
    conAdvertencia: filas.length - validas,
    promedioEstimado:
      conNota > 0 ? Math.trunc((sumaNotas / conNota) * 100 + 1e-9) / 100 : null,
  };
}

async function descomprimirEntradaZip(
  metodo: number,
  datos: Uint8Array,
): Promise<string | null> {
  if (metodo === 0) {
    return new TextDecoder().decode(datos);
  }
  if (metodo === 8 && typeof DecompressionStream !== 'undefined') {
    const flujo = new Blob([new Uint8Array(datos)])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(flujo).text();
  }
  return null;
}

async function leerEntradasXmlXlsx(
  buffer: ArrayBuffer,
): Promise<Map<string, string>> {
  const resultado = new Map<string, string>();
  const bytes = new Uint8Array(buffer);
  const vista = new DataView(buffer);
  let offset = 0;

  while (offset + 30 <= bytes.length) {
    if (vista.getUint32(offset, true) !== 0x04034b50) {
      break;
    }
    const metodo = vista.getUint16(offset + 8, true);
    const tamanoComprimido = vista.getUint32(offset + 18, true);
    const longNombre = vista.getUint16(offset + 26, true);
    const longExtra = vista.getUint16(offset + 28, true);
    const inicioDatos = offset + 30 + longNombre + longExtra;
    const finDatos = inicioDatos + tamanoComprimido;
    if (finDatos > bytes.length) {
      break;
    }

    const nombre = new TextDecoder().decode(
      bytes.slice(offset + 30, offset + 30 + longNombre),
    );
    if (
      nombre === 'xl/sharedStrings.xml' ||
      nombre === 'xl/worksheets/sheet1.xml'
    ) {
      const texto = await descomprimirEntradaZip(
        metodo,
        bytes.slice(inicioDatos, finDatos),
      );
      if (texto !== null) {
        resultado.set(nombre, texto);
      }
    }
    offset = finDatos;
  }

  return resultado;
}

function parsearSharedStrings(xml: string | undefined): string[] {
  if (!xml || typeof DOMParser === 'undefined') {
    return [];
  }
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  return Array.from(doc.getElementsByTagName('si')).map(
    (nodo) => nodo.textContent ?? '',
  );
}

function indiceColumnaDesdeRef(referencia: string | null): number | null {
  if (!referencia) {
    return null;
  }
  const letras = /^[A-Z]+/i.exec(referencia.trim())?.[0]?.toUpperCase();
  if (!letras) {
    return null;
  }
  let indice = 0;
  for (let i = 0; i < letras.length; i += 1) {
    indice = indice * 26 + (letras.charCodeAt(i) - 64);
  }
  return indice - 1;
}

function obtenerTextoCelda(celda: Element, sharedStrings: string[]): string {
  const tipo = celda.getAttribute('t');
  if (tipo === 'inlineStr') {
    return (celda.textContent ?? '').trim();
  }
  const valor = celda.getElementsByTagName('v')[0]?.textContent?.trim() ?? '';
  if (tipo === 's') {
    const indice = Number.parseInt(valor, 10);
    return Number.isNaN(indice) ? '' : (sharedStrings[indice] ?? '').trim();
  }
  return valor;
}

/**
 * Extrae las filas de la primera hoja de un archivo .xlsx para mostrar vista previa local.
 */
export async function previsualizarArchivoCalificaciones(
  archivo: File,
): Promise<FilaVistaPreviaCalificacion[]> {
  if (typeof DOMParser === 'undefined' || typeof archivo.arrayBuffer !== 'function') {
    return [];
  }
  try {
    const buffer = await archivo.arrayBuffer();
    const entradas = await leerEntradasXmlXlsx(buffer);
    const sheetXml = entradas.get('xl/worksheets/sheet1.xml');
    if (!sheetXml) {
      return [];
    }
    const sharedStrings = parsearSharedStrings(
      entradas.get('xl/sharedStrings.xml'),
    );
    const doc = new DOMParser().parseFromString(sheetXml, 'application/xml');
    const nodosFila = Array.from(doc.getElementsByTagName('row'));
    const filas: FilaVistaPreviaCalificacion[] = [];

    for (let i = 1; i < nodosFila.length && filas.length < MAX_FILAS_EXCEL; i += 1) {
      const columnas = ['', '', '', '', '', ''];
      const celdas = Array.from(nodosFila[i].getElementsByTagName('c'));
      celdas.forEach((celda, posicion) => {
        const idx = indiceColumnaDesdeRef(celda.getAttribute('r')) ?? posicion;
        if (idx >= 0 && idx < 6) {
          columnas[idx] = obtenerTextoCelda(celda, sharedStrings);
        }
      });

      if (columnas.some((col) => col.trim().length > 0)) {
        filas.push(evaluarFilaCalificacion(i + 1, columnas));
      }
    }

    return filas;
  } catch {
    return [];
  }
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

/**
 * Pantalla de importación masiva (RF-27) y exportación segura a Excel (RF-26) de calificaciones con vista previa.
 */
export function PantallaImportadorCalificaciones({
  servicioImportacion = servicioImportacionCalificacionesApi,
  servicioAcademico = servicioAcademicoConfigApi,
  previsualizarArchivo = previsualizarArchivoCalificaciones,
  omitirCargaRemota = false,
}: Readonly<PropiedadesPantallaImportadorCalificaciones> = {}) {
  const [cursos, setCursos] = useState<ReadonlyArray<Curso>>(CURSOS_DEMO);
  const [materias, setMaterias] =
    useState<ReadonlyArray<Materia>>(MATERIAS_DEMO);
  const [cursoId, setCursoId] = useState<string>(CURSOS_DEMO[0].id);
  const [materiaId, setMateriaId] = useState<string>(MATERIAS_DEMO[0].id);
  const [trimestre, setTrimestre] = useState<1 | 2 | 3>(1);

  const [archivoSeleccionado, setArchivoSeleccionado] = useState<File | null>(
    null,
  );
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);
  const [vistaPrevia, setVistaPrevia] = useState<
    FilaVistaPreviaCalificacion[]
  >([]);
  const [cargandoPrevia, setCargandoPrevia] = useState<boolean>(false);

  const [enviando, setEnviando] = useState<boolean>(false);
  const [exportando, setExportando] = useState<boolean>(false);
  const [errorOperacion, setErrorOperacion] = useState<string | null>(null);
  const [mensajeExitoExportacion, setMensajeExitoExportacion] = useState<
    string | null
  >(null);
  const [resultadoImportacion, setResultadoImportacion] =
    useState<ResultadoImportacionCalificaciones | null>(null);

  const cargarCatalogos = useCallback(async () => {
    if (omitirCargaRemota) {
      return;
    }
    try {
      const [cursosRemotos, materiasRemotas] = await Promise.all([
        servicioAcademico.listarCursos(),
        servicioAcademico.listarMaterias(),
      ]);
      if (cursosRemotos.length > 0) {
        setCursos(cursosRemotos);
        setCursoId((prev) =>
          cursosRemotos.some((c) => c.id === prev) ? prev : cursosRemotos[0].id,
        );
      }
      if (materiasRemotas.length > 0) {
        setMaterias(materiasRemotas);
        setMateriaId((prev) =>
          materiasRemotas.some((m) => m.id === prev)
            ? prev
            : materiasRemotas[0].id,
        );
      }
    } catch {
      // Mantiene catálogos demo cuando no hay conexión con ms-academico
    }
  }, [omitirCargaRemota, servicioAcademico]);

  useEffect(() => {
    cargarCatalogos().catch(() => undefined);
  }, [cargarCatalogos]);

  const asignacionId = `${cursoId}-${materiaId}`;
  const resumenPrevia = useMemo(
    () => calcularResumenVistaPrevia(vistaPrevia),
    [vistaPrevia],
  );

  const manejarSeleccionArchivo = async (
    evento: ChangeEvent<HTMLInputElement>,
  ) => {
    const archivo = evento.target.files?.[0] ?? null;
    setErrorOperacion(null);
    setResultadoImportacion(null);
    setMensajeExitoExportacion(null);

    if (!archivo) {
      setArchivoSeleccionado(null);
      setErrorArchivo(null);
      setVistaPrevia([]);
      return;
    }

    const errorValidacion = validarArchivoCalificaciones(archivo);
    if (errorValidacion) {
      setArchivoSeleccionado(null);
      setErrorArchivo(errorValidacion);
      setVistaPrevia([]);
      return;
    }

    setErrorArchivo(null);
    setArchivoSeleccionado(archivo);
    setCargandoPrevia(true);
    try {
      const filas = await previsualizarArchivo(archivo);
      setVistaPrevia(filas);
    } finally {
      setCargandoPrevia(false);
    }
  };

  const limpiarSeleccion = () => {
    setArchivoSeleccionado(null);
    setErrorArchivo(null);
    setVistaPrevia([]);
    setResultadoImportacion(null);
    setErrorOperacion(null);
  };

  const manejarConfirmarImportacion = async (evento: FormEvent) => {
    evento.preventDefault();
    if (!archivoSeleccionado) {
      setErrorOperacion('Selecciona un archivo .xlsx válido antes de importar.');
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
      );
      setResultadoImportacion(respuesta);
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
              RF-26 · RF-27 · Carga y exportación segura en Excel (.xlsx)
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
            disabled={exportando}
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
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
            Curso
            <select
              data-testid="select-curso-import-calif"
              value={cursoId}
              onChange={(evento) => setCursoId(evento.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
            >
              {cursos.map((curso) => (
                <option key={curso.id} value={curso.id}>
                  {curso.nivel} {curso.paralelo}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
            Materia
            <select
              data-testid="select-materia-import-calif"
              value={materiaId}
              onChange={(evento) => setMateriaId(evento.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
            >
              {materias.map((materia) => (
                <option key={materia.id} value={materia.id}>
                  {materia.nombre} ({materia.codigo})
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
              Columnas esperadas: Estudiante, Bloque 1, Bloque 2, Refuerzo,
              Proyecto, Examen (máx. 2 MB y {MAX_FILAS_EXCEL} filas).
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
            Solo formato .xlsx · Se analiza localmente antes de enviar
          </span>
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            data-testid="input-archivo-calificaciones"
            onChange={(evento) => {
              manejarSeleccionArchivo(evento).catch(() => undefined);
            }}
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
          <p className="text-xs text-slate-500">Analizando hojas del archivo…</p>
        )}

        {vistaPrevia.length > 0 && (
          <div data-testid="vista-previa-calificaciones" className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-surface p-3 border border-slate-200/70">
                <p className="text-xs text-slate-500 font-semibold">Filas detectadas</p>
                <p className="font-display text-xl font-bold text-primary">
                  {resumenPrevia.total}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-3 border border-emerald-200">
                <p className="text-xs text-emerald-700 font-semibold">Listas</p>
                <p className="font-display text-xl font-bold text-emerald-800">
                  {resumenPrevia.validas}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 p-3 border border-amber-200">
                <p className="text-xs text-amber-800 font-semibold">
                  Observaciones
                </p>
                <p className="font-display text-xl font-bold text-amber-900">
                  {resumenPrevia.conAdvertencia}
                </p>
              </div>
              <div className="rounded-xl bg-surface p-3 border border-slate-200/70">
                <p className="text-xs text-slate-500 font-semibold">
                  Promedio estimado
                </p>
                <p className="font-display text-xl font-bold text-primary">
                  {resumenPrevia.promedioEstimado !== null
                    ? resumenPrevia.promedioEstimado.toFixed(2)
                    : '—'}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-2">Fila</th>
                    <th className="py-2 px-2">Estudiante</th>
                    <th className="py-2 px-2">B1</th>
                    <th className="py-2 px-2">B2</th>
                    <th className="py-2 px-2">Ref.</th>
                    <th className="py-2 px-2">Proy.</th>
                    <th className="py-2 px-2">Exa.</th>
                    <th className="py-2 px-2">Final</th>
                    <th className="py-2 pl-2">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {vistaPrevia.map((fila) => (
                    <tr
                      key={fila.fila}
                      className={fila.advertencia ? 'bg-amber-50/60' : undefined}
                    >
                      <td className="py-2.5 pr-2 font-mono text-slate-500">
                        {fila.fila}
                      </td>
                      <td className="py-2.5 px-2 font-semibold text-primary">
                        {fila.estudiante || '—'}
                      </td>
                      <td className="py-2.5 px-2">{fila.bloque1Texto || '—'}</td>
                      <td className="py-2.5 px-2">{fila.bloque2Texto || '—'}</td>
                      <td className="py-2.5 px-2">{fila.refuerzoTexto || '—'}</td>
                      <td className="py-2.5 px-2">{fila.proyectoTexto || '—'}</td>
                      <td className="py-2.5 px-2">{fila.examenTexto || '—'}</td>
                      <td className="py-2.5 px-2 font-bold text-primary">
                        {fila.notaFinal !== null
                          ? fila.notaFinal.toFixed(2)
                          : 'INCOMPLETA'}
                      </td>
                      <td className="py-2.5 pl-2">
                        {fila.advertencia ? (
                          <span className="text-xs font-medium text-amber-800">
                            {fila.advertencia}
                          </span>
                        ) : fila.estandar ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold border ${CLASE_BADGE_ESTANDAR[fila.estandar]}`}
                          >
                            {fila.estandar} · {fila.cualitativo}
                          </span>
                        ) : (
                          <span className="text-xs text-emerald-700 font-semibold">
                            Válida
                          </span>
                        )}
                      </td>
                    </tr>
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
            disabled={!archivoSeleccionado || enviando}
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
                Calificaciones importadas
              </p>
              <p className="font-display text-2xl font-bold text-emerald-800">
                {resultadoImportacion.importados}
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
