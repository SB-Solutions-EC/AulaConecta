import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Planificacion } from '../api/planificacionesApi';
import type { ActividadCalendarioEstudiante } from '../api/tableroEstudianteApi';
import { VistaCalendarioPlanificacion } from './VistaCalendarioPlanificacion';

const PLANES_PRUEBA: Planificacion[] = [
  {
    id: 'p-aprobada',
    asignacionId: 'a-mat',
    unidad: 1,
    titulo: 'Funciones lineales',
    estado: 'APROBADA',
    datosInformativos: {
      cursoNombre: '9no EGB A',
      materiaNombre: 'Matemática',
      trimestre: 1,
      fechaInicio: '2026-12-01',
      fechaFin: '2026-12-11',
      objetivoAprendizaje: 'Analizar gráficas lineales.',
      ejesTransversales: 'Pensamiento crítico',
      estandarAprendizaje: 'E.M.4.2',
      adaptacionesDua: '',
    },
    semanas: [
      {
        id: 's-1',
        planificacionId: 'p-aprobada',
        numero: 1,
        inicio: '2026-12-01',
        fin: '2026-12-04',
        contenido: {
          destrezas: 'Pendiente e intercepto',
          experiencia: 'Plano cartesiano',
          reflexion: 'Interpretación',
          conceptualizacion: 'y = mx + b',
          aplicacion: 'Modelado de tarifas',
          recursos: 'Geogebra y pizarra',
          indicadoresEvaluacion: 'Grafica rectas correctamente',
        },
        version: 1,
      },
    ],
    version: 2,
  },
  {
    id: 'p-borrador',
    asignacionId: 'a-cnn',
    unidad: 2,
    titulo: 'La célula animal',
    estado: 'BORRADOR',
    datosInformativos: {
      cursoNombre: '9no EGB A',
      materiaNombre: 'Ciencias Naturales',
      fechaInicio: '2026-12-14',
      fechaFin: '2026-12-18',
      objetivoAprendizaje: 'Reconocer organelos.',
      ejesTransversales: 'Salud',
      estandarAprendizaje: 'E.CN.4.1',
      adaptacionesDua: '',
    },
    version: 1,
  },
];

const ACTIVIDADES_PRUEBA: ActividadCalendarioEstudiante[] = [
  {
    id: 'act-1',
    titulo: 'Taller de ecuaciones',
    tipo: 'TAREA',
    materia: 'Matemática',
    fechaEntrega: '2026-12-08',
    entregada: true,
  },
  {
    id: 'act-2',
    titulo: 'Evaluación parcial',
    tipo: 'PRUEBA',
    materia: 'Lengua y Literatura',
    fechaEntrega: '2026-12-15',
    entregada: false,
  },
];

describe('VistaCalendarioPlanificacion (RF-16)', () => {
  it('en modo docente muestra solo aprobadas por defecto, permite incluir borradores y abrir detalle ERCA', () => {
    render(
      <VistaCalendarioPlanificacion
        modo="docente"
        planificaciones={PLANES_PRUEBA}
      />,
    );

    const contenedor = screen.getByTestId('vista-calendario-planificacion');
    expect(contenedor).toHaveTextContent('Semana 1 — Funciones lineales');
    expect(contenedor).not.toHaveTextContent('Unidad 2 — La célula animal');
    // Sin códigos RF visibles en la interfaz
    expect(contenedor.textContent).not.toMatch(/\bRNF?-\d+\b/);

    fireEvent.click(screen.getByTestId('toggle-solo-aprobadas-calendario'));
    expect(contenedor).toHaveTextContent('Unidad 2 — La célula animal');

    fireEvent.click(
      screen.getByTestId('evento-agenda-plan-p-aprobada-sem-s-1'),
    );
    const detalle = screen.getByTestId('detalle-evento-calendario');
    expect(detalle).toHaveTextContent('Pendiente e intercepto');
    expect(detalle).toHaveTextContent('Modelado de tarifas');
    expect(detalle).toHaveTextContent('Geogebra y pizarra');
    expect(detalle).toHaveTextContent('Grafica rectas correctamente');

    fireEvent.click(screen.getByTestId('btn-cerrar-detalle-calendario'));
    expect(
      screen.queryByTestId('detalle-evento-calendario'),
    ).not.toBeInTheDocument();
  });

  it('en modo estudiante permite filtrar por materia/tipo y cambiar a vista mensual navegando meses', () => {
    render(
      <VistaCalendarioPlanificacion
        modo="estudiante"
        actividadesEstudiante={ACTIVIDADES_PRUEBA}
      />,
    );

    expect(screen.getByTestId('calendario-vista-agenda')).toHaveTextContent(
      'Taller de ecuaciones',
    );
    expect(screen.getByTestId('calendario-vista-agenda')).toHaveTextContent(
      'Evaluación parcial',
    );

    fireEvent.change(screen.getByTestId('filtro-tipo-calendario'), {
      target: { value: 'PRUEBA' },
    });
    expect(screen.getByTestId('calendario-vista-agenda')).not.toHaveTextContent(
      'Taller de ecuaciones',
    );
    expect(screen.getByTestId('calendario-vista-agenda')).toHaveTextContent(
      'Evaluación parcial',
    );

    fireEvent.change(screen.getByTestId('filtro-tipo-calendario'), {
      target: { value: 'TODOS' },
    });
    fireEvent.change(screen.getByTestId('filtro-materia-calendario'), {
      target: { value: 'Matemática' },
    });
    expect(screen.getByTestId('calendario-vista-agenda')).toHaveTextContent(
      'Taller de ecuaciones',
    );

    fireEvent.click(screen.getByTestId('btn-vista-mensual'));
    expect(screen.getByTestId('titulo-mes-calendario')).toHaveTextContent(
      'Diciembre 2026',
    );
    expect(screen.getByTestId('dia-calendario-2026-12-08')).toHaveTextContent(
      'Taller de ecuaciones',
    );

    fireEvent.click(screen.getByTestId('btn-mes-siguiente'));
    expect(screen.getByTestId('titulo-mes-calendario')).toHaveTextContent(
      'Enero 2027',
    );
    fireEvent.click(screen.getByTestId('btn-mes-anterior'));
    expect(screen.getByTestId('titulo-mes-calendario')).toHaveTextContent(
      'Diciembre 2026',
    );
  });

  it('muestra estado vacío apropiado cuando no hay eventos', () => {
    const { rerender } = render(
      <VistaCalendarioPlanificacion modo="docente" planificaciones={[]} />,
    );
    expect(screen.getByTestId('calendario-sin-eventos')).toHaveTextContent(
      'No hay planificaciones aprobadas con fechas en el calendario.',
    );

    rerender(
      <VistaCalendarioPlanificacion
        modo="estudiante"
        actividadesEstudiante={[]}
      />,
    );
    expect(screen.getByTestId('calendario-sin-eventos')).toHaveTextContent(
      'No hay entregas ni actividades registradas en el calendario.',
    );
  });
});
