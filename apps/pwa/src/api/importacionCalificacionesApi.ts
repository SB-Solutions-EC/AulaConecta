import {
  clienteHttp,
  ErrorHttpApi,
  type ClienteHttp,
  type CuerpoErrorApi,
} from './clienteHttp';
import {
  MAX_FILAS_EXCEL,
  MIME_XLSX,
  TAMANO_MAXIMO_EXCEL_BYTES,
  type ErrorFilaImportacion,
} from './importacionApi';

export {
  MAX_FILAS_EXCEL,
  MIME_XLSX,
  TAMANO_MAXIMO_EXCEL_BYTES,
  type ErrorFilaImportacion,
};

export interface ResultadoImportacionCalificaciones {
  totalFilas: number;
  importados: number;
  actualizados?: number;
  errores: ErrorFilaImportacion[];
}

export interface ResultadoExportacionExcel {
  blob: Blob;
  nombreArchivo: string;
}

const RUTA_IMPORTAR_CALIFICACIONES = '/api/academico/calificaciones/importar';
const RUTA_EXPORTAR_CALIFICACIONES = '/api/academico/calificaciones/exportar';

function extraerNombreArchivo(
  cabecera: string | null,
  respaldo: string,
): string {
  if (!cabecera) {
    return respaldo;
  }
  const coincidencia = /filename="?([^";\n]+)"?/i.exec(cabecera);
  if (!coincidencia?.[1]) {
    return respaldo;
  }
  const limpio = coincidencia[1]
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
  return limpio || respaldo;
}

/**
 * Cliente HTTP para importación masiva (RF-27) y exportación segura a Excel (RF-26) de calificaciones.
 */
export class ServicioImportacionCalificacionesApi {
  private readonly http: ClienteHttp;

  constructor(http: ClienteHttp = clienteHttp) {
    this.http = http;
  }

  /**
   * Envía un libro Excel (.xlsx) para importar notas de una asignación y trimestre.
   */
  public importarCalificaciones(
    asignacionId: string,
    trimestre: 1 | 2 | 3,
    archivo: File,
  ): Promise<ResultadoImportacionCalificaciones> {
    const formData = new FormData();
    formData.append('asignacionId', asignacionId);
    formData.append('trimestre', String(trimestre));
    formData.append('archivo', archivo);
    return this.http.post<ResultadoImportacionCalificaciones>(
      RUTA_IMPORTAR_CALIFICACIONES,
      formData,
    );
  }

  /**
   * Descarga el libro Excel (.xlsx) oficial de notas finales para la asignación y trimestre dados (RF-26).
   */
  public async exportarCalificaciones(
    asignacionId: string,
    trimestre: 1 | 2 | 3,
  ): Promise<ResultadoExportacionExcel> {
    const params = new URLSearchParams({
      asignacionId,
      trimestre: String(trimestre),
    });
    const token = this.http.obtenerTokenAcceso();
    const cabeceras: Record<string, string> = {
      Accept: MIME_XLSX,
    };
    if (token) {
      cabeceras.Authorization = `Bearer ${token}`;
    }

    const respuesta = await fetch(
      `${RUTA_EXPORTAR_CALIFICACIONES}?${params.toString()}`,
      {
        method: 'GET',
        headers: cabeceras,
        credentials: 'include',
      },
    );

    if (!respuesta.ok) {
      let cuerpoError: Partial<CuerpoErrorApi> | null = null;
      try {
        cuerpoError = (await respuesta.json()) as Partial<CuerpoErrorApi>;
      } catch {
        cuerpoError = null;
      }
      throw new ErrorHttpApi(
        respuesta.status,
        cuerpoError?.codigo ?? `HTTP_${respuesta.status}`,
        cuerpoError?.mensaje ??
          `No se pudo exportar las calificaciones (HTTP ${respuesta.status}).`,
        cuerpoError?.detalles ?? [],
      );
    }

    const nombreArchivo = extraerNombreArchivo(
      respuesta.headers.get('Content-Disposition'),
      `calificaciones-trimestre-${trimestre}.xlsx`,
    );
    const blob = await respuesta.blob();
    return { blob, nombreArchivo };
  }
}

export const servicioImportacionCalificacionesApi =
  new ServicioImportacionCalificacionesApi();
