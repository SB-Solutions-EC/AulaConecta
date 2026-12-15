import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { crearSemanaErcaVacia, TablaSemanasErca } from './TablaSemanasErca';

describe('TablaSemanasErca: texto de actividades ERCA no ejecutable (T1210-A)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mantiene literales los campos largos con etiquetas y atributos de evento', () => {
    const textoImagen = '<img src=x onerror=alert("erca")>';
    const textoScript = '<script>alert("planificacion")</script>';
    const semana = crearSemanaErcaVacia(1, 'plan-xss');
    semana.contenido = {
      ...semana.contenido,
      destrezas: textoImagen,
      experiencia: textoScript,
      reflexion: textoImagen,
      conceptualizacion: textoScript,
      aplicacion: textoImagen,
      recursos: textoScript,
      indicadoresEvaluacion: textoImagen,
    };
    const alerta = vi.spyOn(window, 'alert').mockImplementation(() => undefined);

    const { container } = render(
      <TablaSemanasErca
        semanas={[semana]}
        planificacionId="plan-xss"
        alCambiarSemanas={vi.fn()}
      />,
    );

    const campos: [string, string][] = [
      ['textarea-semana-1-destrezas', textoImagen],
      ['textarea-semana-1-experiencia', textoScript],
      ['textarea-semana-1-reflexion', textoImagen],
      ['textarea-semana-1-conceptualizacion', textoScript],
      ['textarea-semana-1-aplicacion', textoImagen],
      ['input-semana-1-recursos', textoScript],
      ['input-semana-1-indicadores', textoImagen],
    ];

    for (const [testId, valor] of campos) {
      expect(screen.getByTestId(testId)).toHaveValue(valor);
    }

    expect(
      container.querySelectorAll('script, img, svg, iframe, object, embed'),
    ).toHaveLength(0);
    for (const elemento of container.querySelectorAll('*')) {
      expect(
        elemento
          .getAttributeNames()
          .filter((nombre) => /^on/i.test(nombre)),
      ).toEqual([]);
    }
    expect(alerta).not.toHaveBeenCalled();
  });
});
