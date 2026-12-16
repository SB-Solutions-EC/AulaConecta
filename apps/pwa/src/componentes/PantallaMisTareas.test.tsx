import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TareaDelEstudiante } from '../api/misTareasApi';
import { PantallaMisTareas, adaptarMisTareas } from './PantallaMisTareas';

const BASE: TareaDelEstudiante = {
  id: 'tar-1',
  asignacionId: 'asig-1',
  periodoId: 'per-2',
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
const SIN_NOTA: TareaDelEstudiante = { ...BASE, id: 'tar-2', tipo: 'TAREA', titulo: 'Taller de fracciones', entrega: null };

describe('PantallaMisTareas (actividades reales del estudiante)', () => {
  it('adapta la respuesta: la nota y la retroalimentación quedan como entrega calificada', () => {
    const { tareas, entregas, mapaMaterias, mapaCursos } = adaptarMisTareas([BASE, SIN_NOTA]);
    expect(tareas.map((t) => t.titulo)).toEqual(['Prueba de números enteros', 'Taller de fracciones']);
    expect(entregas.get('tar-1')).toMatchObject({ estado: 'CALIFICADA', calificacion: 4.5, observacionDocente: 'Repasa la resta de enteros.' });
    expect(entregas.has('tar-2')).toBe(false);
    expect(mapaMaterias.get('mat-1')).toBe('Matemática');
    expect(mapaCursos.get('cur-1')).toBe('8vo EGB A');
  });

  it('muestra las actividades del servidor, sin datos de ejemplo', async () => {
    render(<PantallaMisTareas servicio={{ listar: vi.fn().mockResolvedValue([BASE, SIN_NOTA]) }} />);
    expect(await screen.findByText('Prueba de números enteros')).toBeInTheDocument();
    expect(screen.getByText('Taller de fracciones')).toBeInTheDocument();
    expect(screen.queryByText('Taller de ecuaciones lineales')).not.toBeInTheDocument();
  });

  it('si el servidor falla, lo dice y permite reintentar', async () => {
    const listar = vi.fn().mockRejectedValueOnce(new Error('sin red')).mockResolvedValueOnce([BASE]);
    render(<PantallaMisTareas servicio={{ listar }} />);
    fireEvent.click(await screen.findByRole('button', { name: /Reintentar/i }));
    await waitFor(() => expect(screen.getByText('Prueba de números enteros')).toBeInTheDocument());
    expect(listar).toHaveBeenCalledTimes(2);
  });
});
