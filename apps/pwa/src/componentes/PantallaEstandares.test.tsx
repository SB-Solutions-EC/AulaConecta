import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { servicioAcademicoConfigApi } from '../api/academicoConfigApi';
import { ErrorHttpApi } from '../api/clienteHttp';
import { servicioReportesEstandaresApi } from '../api/reportesEstandaresApi';
import {
  PantallaEstandares,
  calcularPorcentajesEstandares,
} from './PantallaEstandares';

describe('PantallaEstandares (RF-23: Hoja de estándares DA/AA/PA/NA)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calcula correctamente porcentajes, cumplimiento y estado vacío', () => {
    const lleno = calcularPorcentajesEstandares({
      asignacionId: 'asig-1',
      trimestre: 1,
      totalEstudiantes: 25,
      distribucion: { DA: 9, AA: 10, PA: 4, NA: 2 },
    });

    expect(lleno.cumplen).toBe(19);
    expect(lleno.porcentajeCumplen).toBe(76);
    expect(lleno.enRiesgo).toBe(6);
    expect(lleno.porcentajeEnRiesgo).toBe(24);
    expect(lleno.sinNota).toBe(0);

    const vacio = calcularPorcentajesEstandares({
      asignacionId: 'asig-1',
      trimestre: 1,
      totalEstudiantes: 0,
      distribucion: { DA: 0, AA: 0, PA: 0, NA: 0 },
    });
    expect(vacio.porcentajeCumplen).toBe(0);
    expect(vacio.filas.every((f) => f.porcentaje === 0)).toBe(true);
  });

  it('renderiza las tarjetas, barra proporcional, totales y tabla oficial', () => {
    render(<PantallaEstandares omitirCargaRemota />);

    expect(screen.getByTestId('pantalla-estandares')).toBeInTheDocument();
    expect(screen.getByTestId('tarjeta-estandar-DA')).toHaveTextContent('9');
    expect(screen.getByTestId('tarjeta-estandar-DA')).toHaveTextContent(
      '36.0%',
    );
    expect(screen.getByTestId('resumen-cumplen-estandar')).toHaveTextContent(
      '19 (76.0%)',
    );
    expect(screen.getByTestId('resumen-riesgo-estandar')).toHaveTextContent(
      '6 (24.0%)',
    );
    expect(screen.getByTestId('tabla-estandares')).toHaveTextContent(
      'Total estudiantes evaluados (25 de 25)',
    );
  });

  it('consulta la API al cambiar trimestre y muestra estado vacío o error 403', async () => {
    vi.spyOn(servicioAcademicoConfigApi, 'listarCursos').mockResolvedValue([]);
    vi.spyOn(servicioAcademicoConfigApi, 'listarMaterias').mockResolvedValue([]);
    const reporteSpy = vi
      .spyOn(servicioReportesEstandaresApi, 'obtenerReporteEstandares')
      .mockResolvedValueOnce({
        asignacionId: 'demo-curso-1-demo-mat-1',
        trimestre: 1,
        totalEstudiantes: 10,
        distribucion: { DA: 5, AA: 3, PA: 1, NA: 1 },
      })
      .mockResolvedValueOnce({
        asignacionId: 'demo-curso-1-demo-mat-1',
        trimestre: 2,
        totalEstudiantes: 0,
        distribucion: { DA: 0, AA: 0, PA: 0, NA: 0 },
      })
      .mockRejectedValueOnce(
        new ErrorHttpApi(403, 'PROHIBIDO', 'Sin permiso para esta asignación'),
      );

    render(<PantallaEstandares />);

    await waitFor(() => {
      expect(screen.getByTestId('tarjeta-estandar-DA')).toHaveTextContent(
        '50.0%',
      );
    });

    fireEvent.change(screen.getByTestId('select-trimestre-estandares'), {
      target: { value: '2' },
    });
    await waitFor(() => {
      expect(reporteSpy).toHaveBeenCalledWith({
        asignacionId: 'demo-curso-1-demo-mat-1',
        trimestre: 2,
      });
      expect(screen.getByTestId('sin-datos-estandares')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('select-trimestre-estandares'), {
      target: { value: '3' },
    });
    await waitFor(() => {
      expect(screen.getByTestId('aviso-error-estandares')).toHaveTextContent(
        /Sin permiso para esta asignación/i,
      );
    });
  });
});
