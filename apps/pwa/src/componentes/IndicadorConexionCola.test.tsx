import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CambioEnCola } from '../offline/colaCambios';
import { IndicadorConexionCola } from './IndicadorConexionCola';

const CAMBIOS_DEMO: CambioEnCola[] = [
  {
    operationId: 'op-1',
    entity: 'asistencia',
    entityId: 'a-1',
    operation: 'CREATE',
    baseVersion: 0,
    changedFields: ['estado'],
    payload: { estado: 'PRESENTE' },
    estado: 'PENDIENTE',
    intentos: 0,
    creadoEn: '2026-12-31T14:00:00Z',
    actualizadoEn: '2026-12-31T14:00:00Z',
  },
  {
    operationId: 'op-2',
    entity: 'calificacion',
    entityId: 'c-1',
    operation: 'UPDATE',
    baseVersion: 1,
    changedFields: ['notaFinal'],
    payload: { notaFinal: 8.5 },
    estado: 'CONFLICTO',
    intentos: 1,
    ultimoError: 'El registro cambió en el servidor',
    creadoEn: '2026-12-31T14:05:00Z',
    actualizadoEn: '2026-12-31T14:06:00Z',
  },
];

describe('IndicadorConexionCola', () => {
  it('mantiene indicador sr-only En línea cuando no hay cambios pendientes', () => {
    render(<IndicadorConexionCola enLinea />);

    expect(screen.getByTestId('indicador-red')).toHaveTextContent('En línea');
    expect(
      screen.queryByTestId('contador-cola-offline'),
    ).not.toBeInTheDocument();
  });

  it('muestra Sin conexión y permite abrir el panel y descartar cambios sin exponer códigos RF', () => {
    const descartarMock = vi.fn();
    render(
      <IndicadorConexionCola
        enLinea={false}
        cambiosPendientes={CAMBIOS_DEMO}
        alDescartarCambio={descartarMock}
      />,
    );

    expect(screen.getByTestId('indicador-red')).toHaveTextContent(
      'Sin conexión',
    );
    const contador = screen.getByTestId('contador-cola-offline');
    expect(contador).toHaveTextContent('2 cambios pendientes');

    fireEvent.click(contador);
    const panel = screen.getByTestId('panel-cola-cambios');
    expect(panel).toBeInTheDocument();
    expect(panel.textContent).not.toMatch(/\bRNF?-\d+\b/);
    expect(panel).toHaveTextContent('Asistencia');
    expect(panel).toHaveTextContent('Calificación');
    expect(panel).toHaveTextContent('El registro cambió en el servidor');

    fireEvent.click(screen.getByTestId('btn-descartar-cambio-op-1'));
    expect(descartarMock).toHaveBeenCalledWith('op-1');
  });
});
