import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Planificacion } from '../api/planificacionesApi';
import {
  FlujoEstadosPlanificacion,
  obtenerTransicionesPermitidas,
  validarListaParaRevision,
} from './FlujoEstadosPlanificacion';
import { crearSemanaErcaVacia } from './TablaSemanasErca';

const PLAN_BASE: Planificacion = {
  id: 'plan-1',
  asignacionId: 'c1-m1',
  unidad: 1,
  titulo: 'Ecuaciones lineales',
  estado: 'BORRADOR',
  datosInformativos: {
    objetivoAprendizaje: 'Resolver ecuaciones.',
    ejesTransversales: 'Pensamiento lógico',
    estandarAprendizaje: 'E.M.4.1',
    adaptacionesDua: 'Apoyo visual',
  },
  semanas: [],
  version: 1,
};

describe('FlujoEstadosPlanificacion (T1211-C, RF-10, RF-11)', () => {
  it('resuelve transiciones válidas según rol y estado y valida requisitos de envío', () => {
    expect(
      obtenerTransicionesPermitidas('BORRADOR', 'DOCENTE').map((t) => t.destino),
    ).toEqual(['EN_REVISION']);
    expect(
      obtenerTransicionesPermitidas('CON_OBSERVACIONES', 'DOCENTE').map(
        (t) => t.destino,
      ),
    ).toEqual(['EN_REVISION']);
    expect(obtenerTransicionesPermitidas('EN_REVISION', 'DOCENTE')).toEqual([]);

    expect(
      obtenerTransicionesPermitidas('EN_REVISION', 'ADMIN').map((t) => t.destino),
    ).toEqual(['APROBADA', 'CON_OBSERVACIONES']);
    expect(obtenerTransicionesPermitidas('BORRADOR', 'ADMIN')).toEqual([]);
    expect(obtenerTransicionesPermitidas('BORRADOR', 'ESTUDIANTE')).toEqual([]);

    expect(
      validarListaParaRevision('Ecuaciones', PLAN_BASE.datosInformativos, []),
    ).toMatch(/al menos una semana ERCA/i);

    const semSinFases = crearSemanaErcaVacia(1, 'plan-1');
    expect(
      validarListaParaRevision(
        'Ecuaciones',
        PLAN_BASE.datosInformativos,
        [semSinFases],
      ),
    ).toMatch(/al menos una actividad en las fases ERCA/i);

    semSinFases.contenido.experiencia = 'Dinámica';
    expect(
      validarListaParaRevision(
        'Ecuaciones',
        PLAN_BASE.datosInformativos,
        [semSinFases],
      ),
    ).toBeNull();
  });

  it('no ofrece transiciones inválidas para el rol y estado activos', () => {
    const alSolicitarCambioEstado = vi.fn().mockResolvedValue(undefined);
    const escenariosInvalidos = [
      { estado: 'EN_REVISION', rol: 'DOCENTE' },
      { estado: 'BORRADOR', rol: 'ADMIN' },
      { estado: 'CON_OBSERVACIONES', rol: 'ADMIN' },
      { estado: 'APROBADA', rol: 'DOCENTE' },
      { estado: 'APROBADA', rol: 'ADMIN' },
      { estado: 'BORRADOR', rol: 'ESTUDIANTE' },
    ] as const;

    for (const { estado, rol } of escenariosInvalidos) {
      const { container, unmount } = render(
        <FlujoEstadosPlanificacion
          planificacion={{ ...PLAN_BASE, estado }}
          rolActivo={rol}
          alSolicitarCambioEstado={alSolicitarCambioEstado}
        />,
      );

      expect(
        container.querySelectorAll('[data-testid^="btn-transicion-"]'),
      ).toHaveLength(0);
      unmount();
    }

    expect(alSolicitarCambioEstado).not.toHaveBeenCalled();
  });

  it('muestra botones según rol y solicita confirmación antes de cambiar de estado', async () => {
    const alSolicitar = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <FlujoEstadosPlanificacion
        planificacion={PLAN_BASE}
        rolActivo="DOCENTE"
        alSolicitarCambioEstado={alSolicitar}
      />,
    );

    expect(screen.getByTestId('paso-estado-BORRADOR')).toHaveAttribute(
      'aria-current',
      'step',
    );
    fireEvent.click(screen.getByTestId('btn-transicion-EN_REVISION'));
    expect(
      screen.getByTestId('confirmacion-cambio-estado'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('btn-cancelar-cambio-estado'));
    expect(
      screen.queryByTestId('confirmacion-cambio-estado'),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('btn-transicion-EN_REVISION'));
    fireEvent.click(screen.getByTestId('btn-confirmar-cambio-estado'));

    await waitFor(() => {
      expect(alSolicitar).toHaveBeenCalledWith('EN_REVISION');
    });

    rerender(
      <FlujoEstadosPlanificacion
        planificacion={{
          ...PLAN_BASE,
          estado: 'EN_REVISION',
          enviadaEn: '2026-12-14T10:00:00Z',
        }}
        rolActivo="ADMIN"
        alSolicitarCambioEstado={alSolicitar}
      />,
    );

    expect(
      screen.getByTestId('btn-transicion-APROBADA'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('btn-transicion-CON_OBSERVACIONES'),
    ).toBeInTheDocument();
  });
});
