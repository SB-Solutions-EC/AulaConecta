import { describe, expect, it, vi } from 'vitest';
import type { ClienteHttp } from './clienteHttp';
import { ServicioPlanificacionesApi } from './planificacionesApi';

describe('ServicioPlanificacionesApi (RF-09)', () => {
  it('lista planificaciones sin filtros o filtradas por asignación y estado', async () => {
    const getMock = vi.fn().mockResolvedValue([]);
    const clienteSimulado = { get: getMock } as unknown as ClienteHttp;
    const api = new ServicioPlanificacionesApi(clienteSimulado);

    await api.listarPlanificaciones();
    expect(getMock).toHaveBeenCalledWith('/api/academico/planificaciones');

    await api.listarPlanificaciones({
      asignacionId: 'asig-1',
      estado: 'BORRADOR',
    });
    expect(getMock).toHaveBeenCalledWith(
      '/api/academico/planificaciones?asignacionId=asig-1&estado=BORRADOR',
    );
  });

  it('obtiene, crea y actualiza planificaciones curriculares', async () => {
    const getMock = vi.fn().mockResolvedValue({ id: 'plan-1', version: 1 });
    const postMock = vi.fn().mockResolvedValue({ id: 'plan-1', version: 1 });
    const putMock = vi.fn().mockResolvedValue({ id: 'plan-1', version: 2 });
    const clienteSimulado = {
      get: getMock,
      post: postMock,
      put: putMock,
    } as unknown as ClienteHttp;
    const api = new ServicioPlanificacionesApi(clienteSimulado);

    await api.obtenerPlanificacion('plan-1');
    expect(getMock).toHaveBeenCalledWith('/api/academico/planificaciones/plan-1');

    await api.crearPlanificacion({
      asignacionId: 'asig-1',
      unidad: 1,
      titulo: '  Unidad de Álgebra  ',
      datosInformativos: {
        objetivoAprendizaje: 'Resolver ecuaciones lineales',
        ejesTransversales: 'Razonamiento lógico',
        estandarAprendizaje: 'M.4.1.2',
        adaptacionesDua: 'Apoyo visual',
      },
    });
    expect(postMock).toHaveBeenCalledWith(
      '/api/academico/planificaciones',
      expect.objectContaining({
        asignacionId: 'asig-1',
        unidad: 1,
        titulo: 'Unidad de Álgebra',
      }),
    );

    await api.actualizarPlanificacion('plan-1', {
      titulo: '  Unidad 1 actualizada  ',
      datosInformativos: {
        objetivoAprendizaje: 'Resolver sistemas 2x2',
        ejesTransversales: 'Pensamiento crítico',
        estandarAprendizaje: 'M.4.1.3',
        adaptacionesDua: 'Lectura guiada',
      },
      version: 1,
    });
    expect(putMock).toHaveBeenCalledWith(
      '/api/academico/planificaciones/plan-1',
      expect.objectContaining({
        titulo: 'Unidad 1 actualizada',
        version: 1,
      }),
    );

    await api.cambiarEstadoPlanificacion('plan-1', {
      estado: 'EN_REVISION',
      version: 2,
    });
    expect(postMock).toHaveBeenCalledWith(
      '/api/academico/planificaciones/plan-1/estado',
      { estado: 'EN_REVISION', version: 2 },
    );

    await api.crearObservacionPlanificacion('plan-1', {
      campo: 'semana_1.conceptualizacion',
      texto: '  Detallar fórmula del discriminante.  ',
    });
    expect(postMock).toHaveBeenCalledWith(
      '/api/academico/planificaciones/plan-1/observaciones',
      {
        campo: 'semana_1.conceptualizacion',
        texto: 'Detallar fórmula del discriminante.',
      },
    );

    await api.listarHistorialPlanificacion('plan-1');
    expect(getMock).toHaveBeenCalledWith(
      '/api/academico/auditoria?entidad=PLANIFICACION&entidadId=plan-1',
    );
  });
});
