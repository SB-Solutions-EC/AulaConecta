import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorHttpApi } from '../api/clienteHttp';
import { PantallaCalificarTareas, validarNota } from './PantallaCalificarTareas';
import { trimestreDeFecha } from './FormularioNuevaActividad';

// Pantalla del docente para calificar tareas, pruebas y proyectos (RF-20, T1120-M).

const ASIGNACION = { id: 'asg-1', materiaId: 'mat-1', cursoId: 'cur-1' };
const TAREA = { id: 'tar-1', asignacionId: 'asg-1', tipo: 'TAREA' as const, bloque: 1, titulo: 'Taller de fracciones', descripcion: null, fechaEntrega: '2026-12-10', version: 1 };
const ESTUDIANTES = [
  { matriculaId: 'm-ana', estudiante: { id: 'e-ana', nombres: 'Ana', apellidos: 'Simulada' } },
  { matriculaId: 'm-cam', estudiante: { id: 'e-cam', nombres: 'Camila', apellidos: 'Inventado' } },
];

function servicioFalso(notas = [{ id: 'n-1', tareaId: 'tar-1', matriculaId: 'm-ana', nota: 9, retroalimentacion: 'Muy bien.', version: 1 }]) {
  return {
    asignaciones: vi.fn().mockResolvedValue([ASIGNACION]),
    nombres: vi.fn().mockResolvedValue({
      cursos: new Map([['cur-1', '8vo EGB A']]),
      materias: new Map([['mat-1', 'Matemática']]),
      anioDeCurso: new Map([['cur-1', 'anio-1']]),
    }),
    trimestres: vi.fn().mockResolvedValue([
      { id: 'tri-1', numero: 1, inicio: '2026-09-01', fin: '2026-11-30', cerrado: true },
      { id: 'tri-2', numero: 2, inicio: '2026-12-01', fin: '2027-03-15', cerrado: false },
    ]),
    crearTarea: vi.fn().mockImplementation((s: object) => Promise.resolve({ id: 'tar-nueva', version: 1, descripcion: null, ...s })),
    tareas: vi.fn().mockResolvedValue([TAREA]),
    estudiantes: vi.fn().mockResolvedValue(ESTUDIANTES),
    notas: vi.fn().mockResolvedValue(notas),
    calificar: vi.fn().mockImplementation((_tarea: string, s: { matriculaId: string; nota: number; retroalimentacion: string | null; version: number }) =>
      Promise.resolve({ id: 'n-2', tareaId: 'tar-1', ...s, version: s.version + 1 }),
    ),
  };
}

describe('PantallaCalificarTareas (RF-20)', () => {
  it('valida la nota: 0 a 10, hasta dos decimales, acepta coma', () => {
    expect(validarNota('7,5')).toEqual({ valor: 7.5 });
    expect(validarNota('10')).toEqual({ valor: 10 });
    expect(validarNota('10.5')).toHaveProperty('error');
    expect(validarNota('8.555')).toHaveProperty('error');
    expect(validarNota('-1')).toHaveProperty('error');
    expect(validarNota('')).toHaveProperty('error');
  });

  it('muestra la materia, la actividad y la lista del curso con las notas ya registradas', async () => {
    render(<PantallaCalificarTareas servicio={servicioFalso()} />);

    expect(await screen.findByRole('option', { name: 'Matemática · 8vo EGB A' })).toBeInTheDocument();
    expect(await screen.findByTestId('input-nota-m-ana')).toHaveValue('9.00');
    expect(screen.getByTestId('input-retro-m-ana')).toHaveValue('Muy bien.');
    expect(screen.getByTestId('input-nota-m-cam')).toHaveValue('');
    expect(screen.getByTestId('resumen-calificadas')).toHaveTextContent('1 de 2 estudiantes con nota');
    expect(screen.getByTestId('boton-guardar-notas')).toBeDisabled();
  });

  it('guarda solo las notas cambiadas con su versión y avisa que se notificó', async () => {
    const servicio = servicioFalso();
    render(<PantallaCalificarTareas servicio={servicio} />);

    fireEvent.change(await screen.findByTestId('input-nota-m-cam'), { target: { value: '5,5' } });
    fireEvent.change(screen.getByTestId('input-retro-m-cam'), { target: { value: 'Repasa fracciones equivalentes.' } });
    fireEvent.click(screen.getByTestId('boton-guardar-notas'));

    await waitFor(() => expect(screen.getByTestId('calificar-aviso')).toHaveTextContent(/1 nota guardada.*aviso/));
    expect(servicio.calificar).toHaveBeenCalledTimes(1);
    expect(servicio.calificar).toHaveBeenCalledWith('tar-1', { matriculaId: 'm-cam', nota: 5.5, retroalimentacion: 'Repasa fracciones equivalentes.', version: 0 });
    expect(screen.getByTestId('input-nota-m-cam')).toHaveValue('5.50');
  });

  it('no envía nada si hay una nota inválida y la marca en rojo', async () => {
    const servicio = servicioFalso();
    render(<PantallaCalificarTareas servicio={servicio} />);

    fireEvent.change(await screen.findByTestId('input-nota-m-cam'), { target: { value: '11' } });
    fireEvent.click(screen.getByTestId('boton-guardar-notas'));

    expect(await screen.findByTestId('error-nota-m-cam')).toHaveTextContent('La nota va de 0 a 10.');
    expect(screen.getByTestId('calificar-error')).toBeInTheDocument();
    expect(servicio.calificar).not.toHaveBeenCalled();
  });

  it('si otra sesión cambió la nota (409) lo explica en la fila', async () => {
    const servicio = servicioFalso();
    servicio.calificar.mockRejectedValueOnce(new ErrorHttpApi(409, 'CONFLICTO_VERSION', 'La nota cambió.'));
    render(<PantallaCalificarTareas servicio={servicio} />);

    fireEvent.change(await screen.findByTestId('input-nota-m-ana'), { target: { value: '8' } });
    fireEvent.click(screen.getByTestId('boton-guardar-notas'));

    const fila = await screen.findByTestId('fila-nota-m-ana');
    await waitFor(() => expect(within(fila).getByTestId('error-nota-m-ana')).toHaveTextContent(/Otra sesión cambió esta nota/));
  });

  it('sin materias asignadas lo dice en lugar de mostrar una tabla vacía', async () => {
    const servicio = servicioFalso();
    servicio.asignaciones.mockResolvedValue([]);
    render(<PantallaCalificarTareas servicio={servicio} />);

    expect(await screen.findByTestId('calificar-sin-asignaciones')).toHaveTextContent('Todavía no tienes materias asignadas');
  });

  it('crea una actividad: deduce el trimestre de la fecha, rechaza un trimestre cerrado y la deja seleccionada', async () => {
    const servicio = servicioFalso();
    render(<PantallaCalificarTareas servicio={servicio} />);

    fireEvent.click(await screen.findByTestId('boton-nueva-actividad'));
    const formulario = screen.getByTestId('formulario-nueva-actividad');
    fireEvent.change(within(formulario).getByTestId('nueva-tipo'), { target: { value: 'PRUEBA' } });
    fireEvent.change(within(formulario).getByTestId('nueva-titulo'), { target: { value: 'Prueba de ecuaciones' } });

    fireEvent.change(within(formulario).getByTestId('nueva-fecha'), { target: { value: '2026-11-20' } });
    expect(within(formulario).getByTestId('nueva-trimestre')).toHaveTextContent('Trimestre 1 (cerrado)');
    fireEvent.click(within(formulario).getByTestId('nueva-guardar'));
    expect(await within(formulario).findByTestId('nueva-error')).toHaveTextContent('ya está cerrado');
    expect(servicio.crearTarea).not.toHaveBeenCalled();

    fireEvent.change(within(formulario).getByTestId('nueva-fecha'), { target: { value: '2026-12-18' } });
    fireEvent.click(within(formulario).getByTestId('nueva-guardar'));

    await waitFor(() => expect(screen.queryByTestId('formulario-nueva-actividad')).not.toBeInTheDocument());
    expect(servicio.crearTarea).toHaveBeenCalledWith({
      asignacionId: 'asg-1',
      periodoId: 'tri-2',
      tipo: 'PRUEBA',
      bloque: 1,
      titulo: 'Prueba de ecuaciones',
      descripcion: null,
      fechaEntrega: '2026-12-18',
      enlaceRecurso: null,
    });
    expect(screen.getByTestId('actividad-tar-nueva')).toHaveAttribute('aria-pressed', 'true');
  });

  it('rechaza un enlace que no sea http(s)', async () => {
    const servicio = servicioFalso();
    render(<PantallaCalificarTareas servicio={servicio} />);

    fireEvent.click(await screen.findByTestId('boton-nueva-actividad'));
    fireEvent.change(screen.getByTestId('nueva-titulo'), { target: { value: 'Taller' } });
    fireEvent.change(screen.getByTestId('nueva-fecha'), { target: { value: '2026-12-18' } });
    fireEvent.change(screen.getByTestId('nueva-enlace'), { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(screen.getByTestId('nueva-guardar'));

    expect(await screen.findByTestId('nueva-error')).toHaveTextContent('http:// o https://');
    expect(servicio.crearTarea).not.toHaveBeenCalled();
  });

  it('trimestreDeFecha incluye los extremos del trimestre', () => {
    const t = [{ id: 'a', numero: 1, inicio: '2026-09-01', fin: '2026-11-30', cerrado: false }];
    expect(trimestreDeFecha(t, '2026-09-01')?.id).toBe('a');
    expect(trimestreDeFecha(t, '2026-11-30')?.id).toBe('a');
    expect(trimestreDeFecha(t, '2026-12-01')).toBeUndefined();
  });
});
