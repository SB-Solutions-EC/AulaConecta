import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  TablaSemanasErca,
  contarFasesErcaCompletas,
  crearSemanaErcaVacia,
  validarSemanasErca,
} from './TablaSemanasErca';

describe('TablaSemanasErca (T1210-C, RF-09)', () => {
  it('crea semanas vacías, cuenta fases ERCA completas y valida rangos de fechas', () => {
    const semana = crearSemanaErcaVacia(1, 'plan-1');
    expect(contarFasesErcaCompletas(semana)).toBe(0);

    semana.contenido.experiencia = 'Lluvia de ideas';
    semana.contenido.conceptualizacion = 'Mapa mental';
    expect(contarFasesErcaCompletas(semana)).toBe(2);

    expect(validarSemanasErca([semana])).toBeNull();
    expect(
      validarSemanasErca([
        { ...semana, inicio: '2026-09-20', fin: '2026-09-10' },
      ]),
    ).toMatch(/anterior al inicio/i);
  });

  it('permite agregar, editar fases ERCA, eliminar semanas y respeta soloLectura', () => {
    const alCambiar = vi.fn();
    const inicial = [crearSemanaErcaVacia(1, 'plan-1')];

    const { rerender } = render(
      <TablaSemanasErca
        semanas={inicial}
        planificacionId="plan-1"
        alCambiarSemanas={alCambiar}
      />,
    );

    expect(screen.getByTestId('progreso-erca-semana-1')).toHaveTextContent(
      '0/4 fases ERCA',
    );

    fireEvent.click(screen.getByTestId('btn-agregar-semana-erca'));
    expect(alCambiar).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ numero: 1 }),
        expect.objectContaining({ numero: 2 }),
      ]),
    );

    fireEvent.change(screen.getByTestId('textarea-semana-1-experiencia'), {
      target: { value: 'Dinámica inicial' },
    });
    expect(alCambiar).toHaveBeenLastCalledWith([
      expect.objectContaining({
        contenido: expect.objectContaining({
          experiencia: 'Dinámica inicial',
        }),
      }),
    ]);

    fireEvent.click(screen.getByTestId('btn-eliminar-semana-1'));
    expect(alCambiar).toHaveBeenLastCalledWith([]);

    rerender(
      <TablaSemanasErca
        semanas={inicial}
        planificacionId="plan-1"
        soloLectura
        alCambiarSemanas={alCambiar}
      />,
    );
    expect(screen.getByTestId('btn-agregar-semana-erca')).toBeDisabled();
    expect(screen.getByTestId('btn-eliminar-semana-1')).toBeDisabled();
  });
});
