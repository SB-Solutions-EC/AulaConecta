import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorHttpApi } from '../api/clienteHttp';
import type { TableroEstudiante } from '../api/tableroEstudianteApi';
import {
  PantallaTableroEstudiante,
  consolidarAlertasPromedioBajo,
  construirMatrizHorario,
} from './PantallaTableroEstudiante';

const TABLERO_SIN_ALERTAS: TableroEstudiante = {
  estudianteId: 'est-ok',
  promedioGeneral: 9.1,
  porcentajeAsistencia: 98.0,
  alertasPromedioBajo: [],
  calificaciones: [
    {
      id: 'c1',
      asignacionId: 'asig-1',
      materia: 'Matemática',
      trimestre: 1,
      notaFinal: 9.1,
      cualitativo: 'A-',
    },
  ],
  horario: [
    {
      id: 'h1-lun',
      dia: 1,
      hora: 'h1',
      materia: 'Matemática',
      docente: 'Prof. Lara',
      aula: 'Aula 1',
    },
  ],
  actividadesProximas: [],
};

describe('PantallaTableroEstudiante (RF-28, RF-37)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('construye la matriz semanal y consolida alertas < 7.00 sin duplicados', () => {
    const matriz = construirMatrizHorario([
      { dia: 2, hora: 'h3', materia: 'Física' },
    ]);
    expect(matriz.h3[2]?.materia).toBe('Física');
    expect(matriz.h1[1]).toBeUndefined();

    const alertas = consolidarAlertasPromedioBajo({
      estudianteId: 'est-1',
      promedioGeneral: 6.5,
      porcentajeAsistencia: 90,
      alertasPromedioBajo: [{ materia: 'Matemática', notaFinal: 6.4 }],
      calificaciones: [
        {
          id: 'c1',
          asignacionId: 'a1',
          materia: 'Matemática',
          trimestre: 1,
          notaFinal: 6.4,
          cualitativo: 'C+',
        },
        {
          id: 'c2',
          asignacionId: 'a2',
          materia: 'Química',
          trimestre: 1,
          notaFinal: 5.9,
          cualitativo: 'C-',
        },
      ],
      horario: [],
    });

    expect(alertas).toEqual([
      { materia: 'Química', notaFinal: 5.9 },
      { materia: 'Matemática', notaFinal: 6.4 },
    ]);
  });

  it('renderiza alerta menor a 7.00, KPIs, horario semanal y calendario en modo demo', () => {
    render(<PantallaTableroEstudiante omitirCargaRemota />);

    expect(
      screen.getByTestId('pantalla-tablero-estudiante'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('aviso-modo-demo-est')).toBeInTheDocument();
    expect(screen.getByTestId('alerta-promedio-bajo')).toHaveTextContent(
      /Matemática: 6.45/i,
    );
    expect(screen.getByTestId('kpi-est-promedio')).toHaveTextContent('8.12');
    expect(screen.getByTestId('kpi-est-asistencia')).toHaveTextContent('95.5%');
    expect(screen.getByTestId('kpi-est-alertas')).toHaveTextContent('1');
    // El horario es una sección aparte (RF-37): no se repite en el tablero
    expect(screen.queryByTestId('horario-semanal-estudiante')).not.toBeInTheDocument();
    expect(
      screen.getByTestId('calendario-actividades-estudiante'),
    ).toHaveTextContent('Taller de ecuaciones lineales');

    // Filtra por trimestre 2 sin notas
    fireEvent.change(screen.getByTestId('select-trimestre-tablero-est'), {
      target: { value: '2' },
    });
    expect(
      screen.getByTestId('lista-calificaciones-estudiante'),
    ).toHaveTextContent(/No hay calificaciones registradas/i);
  });

  it('envía estudianteId cuando el rol activo es REPRESENTANTE y muestra estado sin alertas', async () => {
    const obtenerMock = vi.fn().mockResolvedValue(TABLERO_SIN_ALERTAS);

    render(
      <PantallaTableroEstudiante
        rolActivo="REPRESENTANTE"
        servicioTablero={{ obtenerMiTablero: obtenerMock }}
      />,
    );

    await waitFor(() => {
      expect(obtenerMock).toHaveBeenCalledWith({ estudianteId: 'est-rep-1' });
      expect(screen.getByTestId('estado-sin-alertas-est')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('select-representado-tablero'), {
      target: { value: 'est-rep-2' },
    });
    await waitFor(() => {
      expect(obtenerMock).toHaveBeenCalledWith({ estudianteId: 'est-rep-2' });
    });
  });

  it('muestra error 403 si el servidor deniega acceso y respaldo demo ante error de red', async () => {
    const obtenerMock = vi
      .fn()
      .mockRejectedValueOnce(
        new ErrorHttpApi(403, 'PROHIBIDO', 'No puedes ver otro estudiante.'),
      )
      .mockRejectedValueOnce(new Error('Network Error'));

    render(
      <PantallaTableroEstudiante
        servicioTablero={{ obtenerMiTablero: obtenerMock }}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId('error-tablero-estudiante'),
      ).toHaveTextContent(/No puedes ver otro estudiante/i);
    });

    fireEvent.click(screen.getByTestId('btn-actualizar-tablero-est'));
    await waitFor(() => {
      expect(screen.getByTestId('aviso-modo-demo-est')).toBeInTheDocument();
    });
  });

  it('muestra el horario semanal en su propia sección (RF-37)', () => {
    render(<PantallaTableroEstudiante omitirCargaRemota seccion="horario" />);

    expect(screen.getByTestId('horario-semanal-estudiante')).toHaveTextContent('Matemática');
    expect(screen.queryByTestId('calendario-actividades-estudiante')).not.toBeInTheDocument();
  });
});
