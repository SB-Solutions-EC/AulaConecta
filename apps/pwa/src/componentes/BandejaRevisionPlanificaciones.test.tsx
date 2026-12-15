import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Planificacion } from '../api/planificacionesApi';
import {
  BandejaRevisionPlanificaciones,
  construirOpcionesCamposObservables,
  extraerCamposConObservacionesPendientes,
  obtenerEtiquetaCampoObservable,
} from './BandejaRevisionPlanificaciones';
import { crearSemanaErcaVacia } from './TablaSemanasErca';

const PLAN_REVISION: Planificacion = {
  id: 'plan-rev-1',
  asignacionId: 'c1-m1',
  unidad: 3,
  titulo: 'Sistemas de ecuaciones 2x2',
  estado: 'EN_REVISION',
  datosInformativos: {
    cursoNombre: '9no EGB A',
    materiaNombre: 'Matemática',
    docenteNombre: 'Hugo Arias',
    objetivoAprendizaje: 'Resolver sistemas lineales.',
    ejesTransversales: 'Pensamiento crítico',
    estandarAprendizaje: 'E.M.4.2',
    adaptacionesDua: 'Esquemas visuales',
  },
  observaciones: [
    {
      id: 'obs-1',
      planificacionId: 'plan-rev-1',
      autorUsuarioId: 'admin-1',
      campo: 'semana_1.conceptualizacion',
      texto: 'Ampliar ejemplos de sustitución.',
      resuelta: false,
      version: 1,
    },
  ],
  version: 2,
};

describe('BandejaRevisionPlanificaciones (T1214-C, RF-12, RF-13)', () => {
  it('genera opciones de campos observables, etiquetas legibles y conjunto de pendientes', () => {
    const semana = crearSemanaErcaVacia(1, 'plan-rev-1');
    const opciones = construirOpcionesCamposObservables([semana]);

    expect(opciones.some((o) => o.clave === 'objetivoAprendizaje')).toBe(true);
    expect(opciones.some((o) => o.clave === 'semana_1.conceptualizacion')).toBe(
      true,
    );

    expect(obtenerEtiquetaCampoObservable('objetivoAprendizaje')).toBe(
      'Objetivo de aprendizaje',
    );
    expect(obtenerEtiquetaCampoObservable('semana_1.conceptualizacion')).toBe(
      'Semana 1 · Conceptualización',
    );

    const pendientes = extraerCamposConObservacionesPendientes(
      PLAN_REVISION.observaciones,
    );
    expect(pendientes.has('semana_1.conceptualizacion')).toBe(true);
  });

  it('muestra cola de revisión al Administrador, permite agregar observación y enfocar campo', async () => {
    const alCrear = vi.fn().mockResolvedValue(undefined);
    const alEnfocar = vi.fn();

    render(
      <BandejaRevisionPlanificaciones
        rolActivo="ADMIN"
        planificaciones={[PLAN_REVISION]}
        planSeleccionado={PLAN_REVISION}
        semanasActivas={[crearSemanaErcaVacia(1, 'plan-rev-1')]}
        campoEnfocado={null}
        alSeleccionarPlan={vi.fn()}
        alEnfocarCampo={alEnfocar}
        alCrearObservacion={alCrear}
      />,
    );

    expect(screen.getByTestId('cola-revision-admin')).toHaveTextContent(
      'Sistemas de ecuaciones 2x2',
    );

    fireEvent.change(screen.getByTestId('select-campo-observacion'), {
      target: { value: 'objetivoAprendizaje' },
    });
    fireEvent.change(screen.getByTestId('textarea-texto-observacion'), {
      target: { value: 'Alinear objetivo con el estándar E.M.4.2.' },
    });
    fireEvent.click(screen.getByTestId('btn-registrar-observacion'));

    await waitFor(() => {
      expect(alCrear).toHaveBeenCalledWith(
        'objetivoAprendizaje',
        'Alinear objetivo con el estándar E.M.4.2.',
      );
      expect(alEnfocar).toHaveBeenCalledWith('objetivoAprendizaje');
    });

    fireEvent.click(
      screen.getByTestId('btn-enfocar-campo-semana_1.conceptualizacion'),
    );
    expect(alEnfocar).toHaveBeenCalledWith('semana_1.conceptualizacion');
  });
});
