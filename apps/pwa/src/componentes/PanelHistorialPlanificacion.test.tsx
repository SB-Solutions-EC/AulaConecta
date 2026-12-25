import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { EventoHistorialPlanificacion } from '../api/planificacionesApi';
import {
  PanelHistorialPlanificacion,
  extraerResumenCambiosPlanificacion,
  formatearAccionHistorial,
} from './PanelHistorialPlanificacion';

const EVENTOS_EJEMPLO: EventoHistorialPlanificacion[] = [
  {
    id: 'ev-1',
    entidad: 'PLANIFICACION',
    entidadId: 'plan-1',
    accion: 'APROBACION',
    valorAnterior: { estado: 'EN_REVISION', version: 1 },
    valorNuevo: { estado: 'APROBADA', version: 2 },
    usuarioId: 'vicerrector.perez',
    ocurridoEn: '2026-12-14T10:15:00Z',
  },
  {
    id: 'ev-2',
    entidad: 'PLANIFICACION',
    entidadId: 'plan-1',
    accion: 'CAMBIO_APROBADA',
    valorAnterior: {
      estado: 'APROBADA',
      version: 2,
      documento: { titulo: 'Ecuaciones básicas' },
    },
    valorNuevo: {
      estado: 'APROBADA',
      version: 3,
      documento: { titulo: 'Ecuaciones e inecuaciones' },
    },
    usuarioId: 'hugo.arias',
    ocurridoEn: '2026-12-15T09:00:00Z',
  },
];

describe('PanelHistorialPlanificacion (T1215-C, RF-14, RNF-09)', () => {
  it('extrae diferencias anterior -> nuevo incluyendo campos de documento y formatea acciones', () => {
    expect(formatearAccionHistorial('APROBACION').etiqueta).toBe(
      'Aprobación oficial',
    );
    expect(formatearAccionHistorial('CAMBIO_APROBADA').etiqueta).toBe(
      'Edición posterior a aprobación',
    );

    const cambios = extraerResumenCambiosPlanificacion(EVENTOS_EJEMPLO[1]);
    expect(cambios).toEqual(
      expect.arrayContaining([
        { campo: 'Versión', anterior: '2', nuevo: '3' },
        {
          campo: 'Título',
          anterior: 'Ecuaciones básicas',
          nuevo: 'Ecuaciones e inecuaciones',
        },
      ]),
    );
  });

  it('renderiza la bitácora cronológica, filtra por acción y muestra estado vacío', () => {
    const actualizar = vi.fn();
    render(
      <PanelHistorialPlanificacion
        versionActual={3}
        eventos={EVENTOS_EJEMPLO}
        alActualizar={actualizar}
      />,
    );

    expect(
      screen.getByTestId('panel-historial-planificacion'),
    ).toHaveTextContent('v3');
    expect(
      screen.getByTestId('lista-eventos-historial-plan'),
    ).toHaveTextContent('vicerrector.perez');
    expect(
      screen.getByTestId('lista-eventos-historial-plan'),
    ).toHaveTextContent('Ecuaciones e inecuaciones');

    fireEvent.click(screen.getByTestId('btn-actualizar-historial-plan'));
    expect(actualizar).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByTestId('select-filtro-historial-plan'), {
      target: { value: 'CREATE' },
    });
    expect(
      screen.getByTestId('sin-eventos-historial-plan'),
    ).toBeInTheDocument();
  });
});
