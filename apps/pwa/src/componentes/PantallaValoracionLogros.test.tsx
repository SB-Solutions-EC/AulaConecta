import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { servicioAcademicoConfigApi } from '../api/academicoConfigApi';
import { ErrorHttpApi } from '../api/clienteHttp';
import { servicioValoracionLogrosApi } from '../api/valoracionLogrosApi';
import { PantallaValoracionLogros } from './PantallaValoracionLogros';

describe('PantallaValoracionLogros (RF-24: Valoración de logros)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renderiza los 5 niveles de logro, KPIs y tabla oficial desde calculo-notas', () => {
    render(<PantallaValoracionLogros omitirCargaRemota />);

    expect(screen.getByTestId('pantalla-valoracion-logros')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-valoracion-total')).toHaveTextContent('15');
    expect(screen.getByTestId('kpi-valoracion-refuerzo')).toHaveTextContent('3');
    expect(screen.getByTestId('kpi-valoracion-aprobados')).toHaveTextContent(
      '11 / 3',
    );
    expect(screen.getByTestId('nivel-logro-DOMINAN')).toHaveTextContent('5');
    expect(screen.getByTestId('nivel-logro-DOMINAN')).toHaveTextContent('33%');
    expect(screen.getByTestId('nivel-logro-ALCANZAN')).toHaveTextContent('6');
    expect(screen.getByTestId('nivel-logro-INICIADO')).toHaveTextContent('2');
    expect(screen.getByTestId('nivel-logro-NO_INICIADO')).toHaveTextContent(
      '1',
    );
    expect(
      screen.getByTestId('nivel-logro-RETIRADOS_O_SIN_NOTA'),
    ).toHaveTextContent('1');
  });

  it('consulta la API al cambiar trimestre, muestra aviso sinDatos y error 403', async () => {
    vi.spyOn(servicioAcademicoConfigApi, 'listarCursos').mockResolvedValue([]);
    vi.spyOn(servicioAcademicoConfigApi, 'listarMaterias').mockResolvedValue([]);
    const spy = vi
      .spyOn(servicioValoracionLogrosApi, 'obtenerValoracionLogros')
      .mockResolvedValueOnce({
        asignacionId: 'demo-curso-1-demo-mat-1',
        trimestre: 1,
        niveles: {
          DOMINAN: { cantidad: 4, porcentaje: 40 },
          ALCANZAN: { cantidad: 4, porcentaje: 40 },
          INICIADO: { cantidad: 1, porcentaje: 10 },
          NO_INICIADO: { cantidad: 1, porcentaje: 10 },
          RETIRADOS_O_SIN_NOTA: { cantidad: 0, porcentaje: 0 },
        },
        total: 10,
        promedioCurso: 8.2,
        conRefuerzo: 2,
        aprobados: 8,
        enRiesgo: 2,
        sinDatos: false,
      })
      .mockResolvedValueOnce({
        asignacionId: 'demo-curso-1-demo-mat-1',
        trimestre: 2,
        niveles: {
          DOMINAN: { cantidad: 0, porcentaje: 0 },
          ALCANZAN: { cantidad: 0, porcentaje: 0 },
          INICIADO: { cantidad: 0, porcentaje: 0 },
          NO_INICIADO: { cantidad: 0, porcentaje: 0 },
          RETIRADOS_O_SIN_NOTA: { cantidad: 10, porcentaje: 100 },
        },
        total: 10,
        promedioCurso: null,
        conRefuerzo: 0,
        aprobados: 0,
        enRiesgo: 0,
        sinDatos: true,
      })
      .mockRejectedValueOnce(
        new ErrorHttpApi(403, 'PROHIBIDO', 'Sin permisos para este curso'),
      );

    render(<PantallaValoracionLogros />);

    await waitFor(() => {
      expect(screen.getByTestId('kpi-valoracion-promedio')).toHaveTextContent(
        '8.20',
      );
    });

    fireEvent.change(screen.getByTestId('select-trimestre-valoracion'), {
      target: { value: '2' },
    });
    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith({
        asignacionId: 'demo-curso-1-demo-mat-1',
        trimestre: 2,
      });
      expect(
        screen.getByTestId('aviso-sin-datos-valoracion'),
      ).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('select-trimestre-valoracion'), {
      target: { value: '3' },
    });
    await waitFor(() => {
      expect(screen.getByTestId('aviso-error-valoracion')).toHaveTextContent(
        /Sin permisos para este curso/i,
      );
    });
  });
});
