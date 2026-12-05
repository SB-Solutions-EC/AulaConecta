import { describe, expect, it, vi } from 'vitest';
import type { ClienteHttp } from './clienteHttp';
import { ServicioTableroAdministradorApi } from './tableroAdministradorApi';

describe('ServicioTableroAdministradorApi (RF-25)', () => {
  it('consulta el tablero institucional sin filtros cuando no se indica anioLectivoId', async () => {
    const getMock = vi.fn().mockResolvedValue({
      totalEstudiantes: 180,
      promedioGeneral: 8.35,
      porcentajeAsistencia: 94.2,
      planificacionesPendientes: 4,
      cursos: [],
    });
    const clienteSimulado = { get: getMock } as unknown as ClienteHttp;
    const api = new ServicioTableroAdministradorApi(clienteSimulado);

    const resultado = await api.obtenerTableroInstitucional();

    expect(getMock).toHaveBeenCalledWith(
      '/api/academico/reportes/tablero-institucional',
    );
    expect(resultado.totalEstudiantes).toBe(180);
  });

  it('agrega el parámetro anioLectivoId cuando se selecciona un año lectivo', async () => {
    const getMock = vi.fn().mockResolvedValue({
      totalEstudiantes: 210,
      promedioGeneral: 8.5,
      porcentajeAsistencia: 96,
      planificacionesPendientes: 2,
      cursos: [],
    });
    const clienteSimulado = { get: getMock } as unknown as ClienteHttp;
    const api = new ServicioTableroAdministradorApi(clienteSimulado);

    await api.obtenerTableroInstitucional({ anioLectivoId: '  anio-2026  ' });

    expect(getMock).toHaveBeenCalledWith(
      '/api/academico/reportes/tablero-institucional?anioLectivoId=anio-2026',
    );
  });

  it('omite anioLectivoId si solo contiene espacios', async () => {
    const getMock = vi.fn().mockResolvedValue({
      totalEstudiantes: 0,
      promedioGeneral: 0,
      porcentajeAsistencia: 0,
      planificacionesPendientes: 0,
      cursos: [],
    });
    const clienteSimulado = { get: getMock } as unknown as ClienteHttp;
    const api = new ServicioTableroAdministradorApi(clienteSimulado);

    await api.obtenerTableroInstitucional({ anioLectivoId: '   ' });

    expect(getMock).toHaveBeenCalledWith(
      '/api/academico/reportes/tablero-institucional',
    );
  });
});
