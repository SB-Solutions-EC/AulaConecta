import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorHttpApi } from '../api/clienteHttp';
import type {
  RepresentadoVinculado,
  VistaCompletaRepresentante,
} from '../api/representanteApi';
import {
  PantallaVistaRepresentante,
  calcularResumenAsistenciaRepresentado,
} from './PantallaVistaRepresentante';

describe('PantallaVistaRepresentante (RF-38)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calcula el resumen de asistencia por estado', () => {
    const resumen = calcularResumenAsistenciaRepresentado([
      {
        id: '1',
        asignacionId: 'Mat',
        matriculaId: 'm1',
        fecha: '2026-12-10',
        estado: 'PRESENTE',
        justificacion: null,
        estadoJustificacion: null,
        version: 1,
      },
      {
        id: '2',
        asignacionId: 'Mat',
        matriculaId: 'm1',
        fecha: '2026-12-11',
        estado: 'FALTA',
        justificacion: 'Reposo',
        estadoJustificacion: 'SOLICITADA',
        version: 1,
      },
      {
        id: '3',
        asignacionId: 'Mat',
        matriculaId: 'm1',
        fecha: '2026-12-12',
        estado: 'ATRASO',
        justificacion: null,
        estadoJustificacion: null,
        version: 1,
      },
      {
        id: '4',
        asignacionId: 'Mat',
        matriculaId: 'm1',
        fecha: '2026-12-13',
        estado: 'JUSTIFICADA',
        justificacion: 'Cita médica',
        estadoJustificacion: 'APROBADA',
        version: 2,
      },
    ]);

    expect(resumen).toEqual({
      total: 4,
      presentes: 1,
      faltas: 1,
      atrasos: 1,
      justificadas: 1,
    });
  });

  it('muestra notas, asistencia, calendario, alerta < 7.00 y permite filtrar o cambiar pestañas en modo demo', () => {
    render(<PantallaVistaRepresentante omitirCargaRemota />);

    expect(
      screen.getByTestId('pantalla-vista-representante'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('aviso-modo-demo-rep')).toBeInTheDocument();
    expect(screen.getByTestId('alerta-rep-promedio-bajo')).toHaveTextContent(
      /Matemática: 6.40/i,
    );
    expect(screen.getByTestId('kpi-rep-promedio')).toHaveTextContent('8.15');
    expect(screen.getByTestId('seccion-rep-notas')).toBeInTheDocument();
    expect(screen.getByTestId('seccion-rep-asistencia')).toBeInTheDocument();
    expect(screen.getByTestId('seccion-rep-calendario')).toBeInTheDocument();

    // Filtra asistencia por FALTA
    fireEvent.change(screen.getByTestId('select-rep-estado-asistencia'), {
      target: { value: 'FALTA' },
    });
    expect(
      screen.getByTestId('seccion-rep-asistencia'),
    ).toHaveTextContent('Reposo médico certificado');

    // Filtra trimestre 3 sin notas
    fireEvent.change(screen.getByTestId('select-rep-trimestre'), {
      target: { value: '3' },
    });
    expect(screen.getByTestId('seccion-rep-notas')).toHaveTextContent(
      /No existen calificaciones registradas/i,
    );

    // Cambia a la pestaña exclusiva de Asistencia
    fireEvent.click(screen.getByTestId('tab-rep-asistencia'));
    expect(
      screen.queryByTestId('seccion-rep-notas'),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('seccion-rep-asistencia')).toBeInTheDocument();
    expect(
      screen.queryByTestId('seccion-rep-calendario'),
    ).not.toBeInTheDocument();
  });

  it('consulta al servidor al cambiar de representado y maneja error 403', async () => {
    const representados: RepresentadoVinculado[] = [
      {
        id: 'est-a',
        matriculaId: 'mat-a',
        nombres: 'Lucía',
        apellidos: 'Ríos',
        curso: '8vo A',
        parentesco: 'Madre',
      },
      {
        id: 'est-b',
        matriculaId: 'mat-b',
        nombres: 'Diego',
        apellidos: 'Ríos',
        curso: '10mo B',
        parentesco: 'Madre',
      },
    ];

    const vistaInicial: Record<string, VistaCompletaRepresentante> = {
      'est-a': {
        representado: representados[0],
        tablero: {
          estudianteId: 'est-a',
          promedioGeneral: 8.4,
          porcentajeAsistencia: 96,
          alertasPromedioBajo: [],
          calificaciones: [],
          horario: [],
          actividadesProximas: [],
        },
        asistencias: [],
      },
      'est-b': {
        representado: representados[1],
        tablero: {
          estudianteId: 'est-b',
          promedioGeneral: 9.2,
          porcentajeAsistencia: 99,
          alertasPromedioBajo: [],
          calificaciones: [],
          horario: [],
          actividadesProximas: [],
        },
        asistencias: [],
      },
    };

    const obtenerMock = vi
      .fn()
      .mockResolvedValueOnce(vistaInicial['est-a'])
      .mockResolvedValueOnce(vistaInicial['est-b'])
      .mockRejectedValueOnce(
        new ErrorHttpApi(403, 'PROHIBIDO', 'No representa a este estudiante.'),
      );

    render(
      <PantallaVistaRepresentante
        representadosIniciales={representados}
        vistaInicialPorId={vistaInicial}
        servicioRepresentante={{ obtenerVistaRepresentado: obtenerMock }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('kpi-rep-promedio')).toHaveTextContent('8.40');
    });

    fireEvent.change(screen.getByTestId('select-representado-vista'), {
      target: { value: 'est-b' },
    });
    await waitFor(() => {
      expect(obtenerMock).toHaveBeenCalledWith(representados[1]);
      expect(screen.getByTestId('kpi-rep-promedio')).toHaveTextContent('9.20');
    });

    fireEvent.click(screen.getByTestId('btn-actualizar-rep'));
    await waitFor(() => {
      expect(
        screen.getByTestId('error-vista-representante'),
      ).toHaveTextContent(/No representa a este estudiante/i);
    });
  });

  it('activa el modo demo si la llamada remota falla por error de red', async () => {
    const obtenerMock = vi.fn().mockRejectedValue(new Error('Sin red'));

    render(
      <PantallaVistaRepresentante
        servicioRepresentante={{ obtenerVistaRepresentado: obtenerMock }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('aviso-modo-demo-rep')).toBeInTheDocument();
    });
  });
});
