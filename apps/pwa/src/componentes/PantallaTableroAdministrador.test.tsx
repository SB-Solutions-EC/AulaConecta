import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { servicioAcademicoConfigApi } from '../api/academicoConfigApi';
import { ErrorHttpApi } from '../api/clienteHttp';
import {
  servicioTableroAdministradorApi,
  type TableroInstitucional,
} from '../api/tableroAdministradorApi';
import {
  PantallaTableroAdministrador,
  calcularResumenTablero,
  clasificarPromedioCurso,
} from './PantallaTableroAdministrador';

const TABLERO_PRUEBA: TableroInstitucional = {
  totalEstudiantes: 120,
  promedioGeneral: 8.24,
  porcentajeAsistencia: 94.5,
  planificacionesPendientes: 3,
  cursos: [
    { cursoId: 'c1', nombre: '8vo EGB A', promedio: 9.15, enRiesgo: 1 },
    { cursoId: 'c2', nombre: '9no EGB A', promedio: 7.8, enRiesgo: 4 },
    { cursoId: 'c3', nombre: '10mo EGB A', promedio: 6.45, enRiesgo: 7 },
  ],
};

describe('PantallaTableroAdministrador (RF-25)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clasifica promedios y calcula resumen institucional correctamente', () => {
    expect(clasificarPromedioCurso(9.0)).toBe('OPTIMO');
    expect(clasificarPromedioCurso(7.5)).toBe('ACEPTABLE');
    expect(clasificarPromedioCurso(6.99)).toBe('RIESGO');

    const resumen = calcularResumenTablero(TABLERO_PRUEBA);
    expect(resumen.totalCursos).toBe(3);
    expect(resumen.totalEnRiesgo).toBe(12);
    expect(resumen.porcentajeEnRiesgo).toBe(10);
    expect(resumen.cursosSobresalientes).toBe(1);
    expect(resumen.cursosSatisfactorios).toBe(1);
    expect(resumen.cursosBajoMinimo).toBe(1);
    expect(resumen.mejorCurso?.cursoId).toBe('c1');
    expect(resumen.cursoPrioritario?.cursoId).toBe('c3');
  });

  it('renderiza KPIs, los 3 gráficos SVG, tabla de cursos y selección interactiva', () => {
    render(
      <PantallaTableroAdministrador
        omitirCargaRemota
        tableroInicial={TABLERO_PRUEBA}
      />,
    );

    expect(
      screen.getByTestId('pantalla-tablero-administrador'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('aviso-modo-demo-tablero')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-tablero-estudiantes')).toHaveTextContent(
      '120',
    );
    expect(screen.getByTestId('kpi-tablero-promedio')).toHaveTextContent(
      '8.24',
    );
    expect(screen.getByTestId('kpi-tablero-asistencia')).toHaveTextContent(
      '94.5%',
    );
    expect(screen.getByTestId('kpi-tablero-planificaciones')).toHaveTextContent(
      '3',
    );

    expect(screen.getByTestId('grafico-promedio-cursos')).toBeInTheDocument();
    expect(
      screen.getByTestId('grafico-distribucion-cursos'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('grafico-riesgo-cursos')).toBeInTheDocument();
    expect(screen.getByTestId('tabla-cursos-tablero')).toBeInTheDocument();

    // Cambia el criterio de ordenamiento y selecciona un curso en la tabla
    fireEvent.change(screen.getByTestId('select-orden-cursos-tablero'), {
      target: { value: 'riesgo-desc' },
    });
    const filas = screen
      .getByTestId('tabla-cursos-tablero')
      .querySelectorAll('tbody tr');
    expect(filas[0]).toHaveTextContent('10mo EGB A');

    fireEvent.click(filas[0]);
    expect(
      screen.getByTestId('detalle-curso-seleccionado'),
    ).toHaveTextContent('10mo EGB A: 6.45 · 7 en riesgo');
  });

  it('consulta la API al cambiar año lectivo, muestra estado vacío y error 403', async () => {
    vi.spyOn(servicioAcademicoConfigApi, 'listarAniosLectivos').mockResolvedValue(
      [
        {
          id: 'anio-2026',
          nombre: '2026 - 2027',
          inicio: '2026-09-01',
          fin: '2027-06-30',
          activo: true,
          version: 1,
        },
      ],
    );

    const spyTablero = vi
      .spyOn(servicioTableroAdministradorApi, 'obtenerTableroInstitucional')
      .mockResolvedValueOnce(TABLERO_PRUEBA)
      .mockResolvedValueOnce({
        totalEstudiantes: 0,
        promedioGeneral: 0,
        porcentajeAsistencia: 0,
        planificacionesPendientes: 0,
        cursos: [],
      })
      .mockRejectedValueOnce(
        new ErrorHttpApi(403, 'ACCESO_DENEGADO', 'Solo el Administrador accede'),
      );

    render(<PantallaTableroAdministrador />);

    await waitFor(() => {
      expect(screen.getByTestId('kpi-tablero-estudiantes')).toHaveTextContent(
        '120',
      );
    });
    expect(
      screen.queryByTestId('aviso-modo-demo-tablero'),
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('select-anio-tablero'), {
      target: { value: 'anio-2026' },
    });
    await waitFor(() => {
      expect(spyTablero).toHaveBeenCalledWith({ anioLectivoId: 'anio-2026' });
      expect(
        screen.getByTestId('aviso-sin-cursos-tablero'),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('btn-actualizar-tablero'));
    await waitFor(() => {
      expect(
        screen.getByTestId('error-tablero-administrador'),
      ).toHaveTextContent(/Solo el Administrador accede/i);
    });
  });

  it('activa el modo demostración si la API falla por red', async () => {
    vi.spyOn(
      servicioAcademicoConfigApi,
      'listarAniosLectivos',
    ).mockRejectedValue(new Error('Sin red'));
    vi.spyOn(
      servicioTableroAdministradorApi,
      'obtenerTableroInstitucional',
    ).mockRejectedValue(new Error('Network Error'));

    render(<PantallaTableroAdministrador />);

    await waitFor(() => {
      expect(screen.getByTestId('aviso-modo-demo-tablero')).toBeInTheDocument();
    });
    expect(screen.getByTestId('kpi-tablero-estudiantes')).toHaveTextContent(
      '184',
    );
  });
});
