import { describe, expect, it, vi } from 'vitest';
import { ErrorHttpApi } from './clienteHttp';
import {
  ServicioRepresentanteApi,
  type RepresentadoVinculado,
} from './representanteApi';

const REPRESENTADO: RepresentadoVinculado = {
  id: 'est-10',
  matriculaId: 'mat-10',
  nombres: 'Sofía',
  apellidos: 'Mendoza',
  curso: '8vo EGB A',
  parentesco: 'Madre',
};

describe('ServicioRepresentanteApi (RF-38)', () => {
  it('obtiene en paralelo el tablero y las asistencias del representado', async () => {
    const obtenerMiTablero = vi.fn().mockResolvedValue({
      estudianteId: 'est-10',
      promedioGeneral: 8.5,
      porcentajeAsistencia: 95,
      alertasPromedioBajo: [],
      calificaciones: [],
      horario: [],
    });
    const listarAsistencias = vi.fn().mockResolvedValue([
      {
        id: 'asis-1',
        asignacionId: 'asig-1',
        matriculaId: 'mat-10',
        fecha: '2026-12-02',
        estado: 'PRESENTE',
        justificacion: null,
        estadoJustificacion: null,
        version: 1,
      },
    ]);

    const servicio = new ServicioRepresentanteApi(
      { obtenerMiTablero },
      { listarAsistencias },
    );

    const vista = await servicio.obtenerVistaRepresentado(REPRESENTADO);

    expect(obtenerMiTablero).toHaveBeenCalledWith({ estudianteId: 'est-10' });
    expect(listarAsistencias).toHaveBeenCalledWith({ matriculaId: 'mat-10' });
    expect(vista.tablero.promedioGeneral).toBe(8.5);
    expect(vista.asistencias).toHaveLength(1);
  });

  it('conserva lista vacía si asistencias falla por red, sin bloquear el tablero', async () => {
    const obtenerMiTablero = vi.fn().mockResolvedValue({
      estudianteId: 'est-10',
      promedioGeneral: 8.2,
      porcentajeAsistencia: 94,
      alertasPromedioBajo: [],
      calificaciones: [],
      horario: [],
    });
    const listarAsistencias = vi.fn().mockRejectedValue(new Error('Timeout'));

    const servicio = new ServicioRepresentanteApi(
      { obtenerMiTablero },
      { listarAsistencias },
    );

    const vista = await servicio.obtenerVistaRepresentado(REPRESENTADO);

    expect(vista.tablero.estudianteId).toBe('est-10');
    expect(vista.asistencias).toEqual([]);
  });

  it('propaga ErrorHttpApi 403 si el estudiante no pertenece al representante', async () => {
    const obtenerMiTablero = vi
      .fn()
      .mockRejectedValue(
        new ErrorHttpApi(403, 'ACCESO_DENEGADO', 'Estudiante no vinculado.'),
      );
    const listarAsistencias = vi.fn().mockResolvedValue([]);

    const servicio = new ServicioRepresentanteApi(
      { obtenerMiTablero },
      { listarAsistencias },
    );

    await expect(servicio.obtenerVistaRepresentado(REPRESENTADO)).rejects.toThrow(
      ErrorHttpApi,
    );
  });
});
