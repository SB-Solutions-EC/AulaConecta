import { describe, expect, it, vi } from 'vitest';
import type { ClienteHttp } from './clienteHttp';
import { ServicioReportesEstandaresApi } from './reportesEstandaresApi';

describe('ServicioReportesEstandaresApi (RF-23)', () => {
  it('consulta la hoja de estándares por asignación y trimestre', async () => {
    const getMock = vi.fn().mockResolvedValue({
      asignacionId: 'asig-1',
      trimestre: 2,
      totalEstudiantes: 20,
      distribucion: { DA: 6, AA: 8, PA: 4, NA: 2 },
    });
    const clienteSimulado = { get: getMock } as unknown as ClienteHttp;
    const api = new ServicioReportesEstandaresApi(clienteSimulado);

    const resultado = await api.obtenerReporteEstandares({
      asignacionId: 'asig-1',
      trimestre: 2,
    });

    expect(getMock).toHaveBeenCalledWith(
      '/api/academico/reportes/estandares?asignacionId=asig-1&trimestre=2',
    );
    expect(resultado.distribucion.DA).toBe(6);
  });
});
