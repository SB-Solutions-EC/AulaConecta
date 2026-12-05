import { describe, expect, it, vi } from 'vitest';
import type { ClienteHttp } from './clienteHttp';
import { ServicioValoracionLogrosApi } from './valoracionLogrosApi';

describe('ServicioValoracionLogrosApi (RF-24)', () => {
  it('consulta la valoración de logros por asignación y trimestre', async () => {
    const getMock = vi.fn().mockResolvedValue({
      asignacionId: 'asig-1',
      trimestre: 1,
      total: 15,
    });
    const clienteSimulado = { get: getMock } as unknown as ClienteHttp;
    const api = new ServicioValoracionLogrosApi(clienteSimulado);

    const resultado = await api.obtenerValoracionLogros({
      asignacionId: 'asig-1',
      trimestre: 1,
    });

    expect(getMock).toHaveBeenCalledWith(
      '/api/academico/reportes/valoracion-logros?asignacionId=asig-1&trimestre=1',
    );
    expect(resultado.total).toBe(15);
  });
});
