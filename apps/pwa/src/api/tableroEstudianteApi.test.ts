import { describe, expect, it, vi } from 'vitest';
import type { ClienteHttp } from './clienteHttp';
import { ServicioTableroEstudianteApi } from './tableroEstudianteApi';

describe('ServicioTableroEstudianteApi (RF-28, RF-37, RF-38)', () => {
  it('consulta /reportes/mi-tablero sin parámetros cuando no se indica estudianteId', async () => {
    const getMock = vi.fn().mockResolvedValue({
      estudianteId: 'est-1',
      promedioGeneral: 8.6,
      porcentajeAsistencia: 96,
      alertasPromedioBajo: [],
      calificaciones: [],
      horario: [],
    });
    const clienteSimulado = { get: getMock } as unknown as ClienteHttp;
    const api = new ServicioTableroEstudianteApi(clienteSimulado);

    const resultado = await api.obtenerMiTablero();

    expect(getMock).toHaveBeenCalledWith('/api/academico/reportes/mi-tablero');
    expect(resultado.estudianteId).toBe('est-1');
  });

  it('envía estudianteId cuando el representante consulta a su representado', async () => {
    const getMock = vi.fn().mockResolvedValue({
      estudianteId: 'est-22',
      promedioGeneral: 7.4,
      porcentajeAsistencia: 92,
      alertasPromedioBajo: [{ materia: 'Física', notaFinal: 6.4 }],
      calificaciones: [],
      horario: [],
    });
    const clienteSimulado = { get: getMock } as unknown as ClienteHttp;
    const api = new ServicioTableroEstudianteApi(clienteSimulado);

    await api.obtenerMiTablero({ estudianteId: '  est-22  ' });

    expect(getMock).toHaveBeenCalledWith(
      '/api/academico/reportes/mi-tablero?estudianteId=est-22',
    );
  });

  it('omite estudianteId cuando solo contiene espacios en blanco', async () => {
    const getMock = vi.fn().mockResolvedValue({
      estudianteId: 'est-1',
      promedioGeneral: 8.0,
      porcentajeAsistencia: 95,
      alertasPromedioBajo: [],
      calificaciones: [],
      horario: [],
    });
    const clienteSimulado = { get: getMock } as unknown as ClienteHttp;
    const api = new ServicioTableroEstudianteApi(clienteSimulado);

    await api.obtenerMiTablero({ estudianteId: '   ' });

    expect(getMock).toHaveBeenCalledWith('/api/academico/reportes/mi-tablero');
  });
});
