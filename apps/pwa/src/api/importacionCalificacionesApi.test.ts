import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorHttpApi, type ClienteHttp } from './clienteHttp';
import {
  MIME_XLSX,
  ServicioImportacionCalificacionesApi,
} from './importacionCalificacionesApi';

describe('ServicioImportacionCalificacionesApi (RF-26, RF-27)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('envía FormData con asignacionId, trimestre y archivo al importar calificaciones', async () => {
    const postMock = vi.fn().mockResolvedValue({
      totalFilas: 3,
      importados: 3,
      errores: [],
    });
    const clienteSimulado = {
      post: postMock,
      obtenerTokenAcceso: () => 'tok-123',
    } as unknown as ClienteHttp;
    const api = new ServicioImportacionCalificacionesApi(clienteSimulado);
    const archivo = new File(['xlsx-bytes'], 'notas.xlsx', {
      type: MIME_XLSX,
    });

    const resultado = await api.importarCalificaciones('asig-1', 2, archivo);

    expect(postMock).toHaveBeenCalledTimes(1);
    const [ruta, cuerpo] = postMock.mock.calls[0] as [string, FormData];
    expect(ruta).toBe('/api/academico/calificaciones/importar');
    expect(cuerpo.get('asignacionId')).toBe('asig-1');
    expect(cuerpo.get('trimestre')).toBe('2');
    expect(cuerpo.get('archivo')).toBe(archivo);
    expect(cuerpo.get('soloRevisar')).toBe('false');
    expect(resultado.importados).toBe(3);
  });

  it('descarga el libro .xlsx y extrae el nombre de archivo de Content-Disposition', async () => {
    const blobSimulado = new Blob(['PK'], { type: MIME_XLSX });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({
        'Content-Disposition':
          'attachment; filename="calificaciones-8voA-t1.xlsx"',
      }),
      blob: () => Promise.resolve(blobSimulado),
    });
    vi.stubGlobal('fetch', fetchMock);

    const clienteSimulado = {
      post: vi.fn(),
      obtenerTokenAcceso: () => 'jwt-admin',
    } as unknown as ClienteHttp;
    const api = new ServicioImportacionCalificacionesApi(clienteSimulado);

    const resultado = await api.exportarCalificaciones('asig-9', 1);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/academico/calificaciones/exportar?asignacionId=asig-9&trimestre=1',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: 'Bearer jwt-admin',
          Accept: MIME_XLSX,
        }),
      }),
    );
    expect(resultado.nombreArchivo).toBe('calificaciones-8voA-t1.xlsx');
    expect(resultado.blob).toBe(blobSimulado);
  });

  it('lanza ErrorHttpApi cuando la exportación responde 403 u otro error HTTP', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: () =>
          Promise.resolve({
            codigo: 'ACCESO_DENEGADO',
            mensaje: 'No tienes permiso para exportar esta asignación.',
          }),
      }),
    );

    const clienteSimulado = {
      post: vi.fn(),
      obtenerTokenAcceso: () => null,
    } as unknown as ClienteHttp;
    const api = new ServicioImportacionCalificacionesApi(clienteSimulado);

    await expect(api.exportarCalificaciones('asig-ajena', 1)).rejects.toThrow(
      ErrorHttpApi,
    );
  });
});
