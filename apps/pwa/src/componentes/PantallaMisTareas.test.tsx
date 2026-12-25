import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TareaDelEstudiante } from '../api/misTareasApi';
import { PantallaMisTareas, adaptarMisTareas, resumirPorMateria } from './PantallaMisTareas';

const BASE: TareaDelEstudiante = {
  id: 'tar-1',
  asignacionId: 'asig-1',
  periodoId: 'per-2',
  trimestre: 2,
  tipo: 'PRUEBA',
  bloque: 1,
  titulo: 'Prueba de números enteros',
  descripcion: 'Unidad 1.',
  fechaEntrega: '2026-12-15',
  enlaceRecurso: null,
  version: 1,
  materia: { id: 'mat-1', nombre: 'Matemática' },
  curso: { id: 'cur-1', nivel: '8vo EGB', paralelo: 'A' },
  estudiante: { id: 'est-1', nombres: 'Camila', apellidos: 'Inventado Ruiz' },
  entrega: { id: 'ent-1', nota: 4.5, retroalimentacion: 'Repasa la resta de enteros.', calificadoEn: '2026-12-16T15:00:00.000Z', version: 1 },
};
const SIN_NOTA: TareaDelEstudiante = { ...BASE, id: 'tar-2', tipo: 'TAREA', titulo: 'Taller de fracciones', fechaEntrega: '2026-12-20', entrega: null };
const LENGUA: TareaDelEstudiante = {
  ...BASE,
  id: 'tar-3',
  tipo: 'PROYECTO',
  titulo: 'Lectura de cuentos',
  materia: { id: 'mat-2', nombre: 'Lengua y Literatura' },
  entrega: { ...BASE.entrega!, id: 'ent-3', nota: 9 },
};

describe('PantallaMisTareas (actividades reales del estudiante)', () => {
  it('adapta la respuesta: la nota y la retroalimentación quedan como entrega calificada', () => {
    const { tareas, entregas, mapaMaterias, mapaCursos } = adaptarMisTareas([BASE, SIN_NOTA]);
    expect(tareas.map((t) => t.titulo)).toEqual(['Prueba de números enteros', 'Taller de fracciones']);
    expect(entregas.get('tar-1')).toMatchObject({ estado: 'CALIFICADA', calificacion: 4.5, observacionDocente: 'Repasa la resta de enteros.' });
    expect(entregas.has('tar-2')).toBe(false);
    expect(mapaMaterias.get('mat-1')).toBe('Matemática');
    expect(mapaCursos.get('cur-1')).toBe('8vo EGB A');
  });

  it('resume cada materia: actividades, por calificar, promedio y la próxima fecha', () => {
    const { tareas, entregas, mapaMaterias, mapaCursos } = adaptarMisTareas([BASE, SIN_NOTA, LENGUA]);
    expect(resumirPorMateria(tareas, entregas, mapaMaterias, mapaCursos, '2026-12-16')).toEqual([
      { materiaId: 'mat-2', nombre: 'Lengua y Literatura', curso: '8vo EGB A', total: 1, porCalificar: 0, promedio: 9, proxima: null },
      {
        materiaId: 'mat-1',
        nombre: 'Matemática',
        curso: '8vo EGB A',
        total: 2,
        porCalificar: 1,
        promedio: 4.5,
        proxima: { titulo: 'Taller de fracciones', fecha: '2026-12-20' },
      },
    ]);
  });

  it('empieza con una tarjeta por materia y avisa si el promedio está bajo 7', async () => {
    render(<PantallaMisTareas hoy="2026-12-16" servicio={{ listar: vi.fn().mockResolvedValue([BASE, SIN_NOTA, LENGUA]) }} />);
    const mate = await screen.findByTestId('tarjeta-materia-mat-1');
    expect(mate).toHaveTextContent('Matemática');
    expect(mate).toHaveTextContent('2 actividades');
    expect(mate).toHaveTextContent('1 por calificar');
    expect(mate).toHaveTextContent('Promedio 4.50');
    expect(mate).toHaveTextContent('Requiere refuerzo');
    expect(mate).toHaveTextContent('Próxima: Taller de fracciones');
    expect(screen.getByTestId('tarjeta-materia-mat-2')).not.toHaveTextContent('Requiere refuerzo');
    // Las actividades no se listan hasta abrir la materia
    expect(screen.queryByText('Prueba de números enteros')).not.toBeInTheDocument();
  });

  it('al abrir una materia la ordena por trimestre y por tipo, sin filtros, y permite volver', async () => {
    const PRIMER_T: TareaDelEstudiante = { ...SIN_NOTA, id: 'tar-4', trimestre: 1, titulo: 'Repaso de naturales', fechaEntrega: '2026-10-01' };
    render(<PantallaMisTareas hoy="2026-12-16" servicio={{ listar: vi.fn().mockResolvedValue([BASE, SIN_NOTA, LENGUA, PRIMER_T]) }} />);
    fireEvent.click(await screen.findByTestId('tarjeta-materia-mat-1'));
    expect(screen.getByRole('heading', { name: 'Matemática' })).toBeInTheDocument();
    // Abre en el trimestre de la próxima actividad pendiente (Taller de fracciones, 2do)
    expect(screen.getByRole('tab', { name: /Segundo trimestre/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('seccion-TAREA')).toHaveTextContent('Taller de fracciones');
    expect(screen.getByTestId('seccion-PRUEBA')).toHaveTextContent('Prueba de números enteros');
    expect(screen.queryByTestId('seccion-PROYECTO')).not.toBeInTheDocument();
    expect(screen.queryByText('Lectura de cuentos')).not.toBeInTheDocument();
    expect(screen.queryByText('Repaso de naturales')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Primer trimestre/ }));
    expect(screen.getByText('Repaso de naturales')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Tercer trimestre/ }));
    expect(screen.getByText('No hay actividades en este trimestre.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Mis materias/i }));
    expect(screen.getByTestId('tarjeta-materia-mat-2')).toBeInTheDocument();
  });

  it('cada actividad se despliega con la descripción y la retroalimentación del docente', async () => {
    render(<PantallaMisTareas hoy="2026-12-16" servicio={{ listar: vi.fn().mockResolvedValue([BASE]) }} />);
    fireEvent.click(await screen.findByTestId('tarjeta-materia-mat-1'));
    const fila = screen.getByTestId('actividad-tar-1');
    expect(fila).toHaveTextContent('4.50');
    expect(fila).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Repasa la resta de enteros.')).not.toBeInTheDocument();
    fireEvent.click(fila);
    expect(fila).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Repasa la resta de enteros.')).toBeInTheDocument();
    expect(screen.getByText('Unidad 1.')).toBeInTheDocument();
  });

  it('si el servidor no envía el trimestre, las actividades igual se ven en "Sin trimestre"', async () => {
    const { trimestre: _omitido, ...sinTrimestre } = BASE;
    render(<PantallaMisTareas hoy="2026-12-16" servicio={{ listar: vi.fn().mockResolvedValue([sinTrimestre]) }} />);
    fireEvent.click(await screen.findByTestId('tarjeta-materia-mat-1'));
    expect(screen.getByRole('tab', { name: /Sin trimestre/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Prueba de números enteros')).toBeInTheDocument();
  });
  it('sin actividades lo dice en vez de mostrar una lista vacía', async () => {
    render(<PantallaMisTareas servicio={{ listar: vi.fn().mockResolvedValue([]) }} />);
    expect(await screen.findByTestId('mis-tareas-vacio')).toHaveTextContent('todavía no han registrado actividades');
  });

  it('muestra las actividades del servidor, sin datos de ejemplo', async () => {
    render(<PantallaMisTareas servicio={{ listar: vi.fn().mockResolvedValue([BASE, SIN_NOTA]) }} />);
    fireEvent.click(await screen.findByTestId('tarjeta-materia-mat-1'));
    expect(await screen.findByText('Prueba de números enteros')).toBeInTheDocument();
    expect(screen.getByText('Taller de fracciones')).toBeInTheDocument();
    expect(screen.queryByText('Taller de ecuaciones lineales')).not.toBeInTheDocument();
  });

  it('si el servidor falla, lo dice y permite reintentar', async () => {
    const listar = vi.fn().mockRejectedValueOnce(new Error('sin red')).mockResolvedValueOnce([BASE]);
    render(<PantallaMisTareas servicio={{ listar }} />);
    fireEvent.click(await screen.findByRole('button', { name: /Reintentar/i }));
    await waitFor(() => expect(screen.getByTestId('tarjeta-materia-mat-1')).toBeInTheDocument());
    expect(listar).toHaveBeenCalledTimes(2);
  });
});
