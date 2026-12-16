import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PantallaTareas } from './PantallaTareas';

describe('PantallaTareas (RF-19: Docente y Estudiante)', () => {
  it('permite al docente validar, publicar una actividad y calificar una entrega', async () => {
    render(<PantallaTareas rolActivo="DOCENTE" nombreUsuario="carlos.docente" omitirCargaRemota />);

    expect(screen.getByTestId('vista-tareas-docente')).toBeInTheDocument();

    // Validación de título vacío
    fireEvent.click(screen.getByTestId('boton-publicar-tarea'));
    expect(screen.getByTestId('aviso-error-tareas')).toHaveTextContent(
      /Ingresa un título/i,
    );

    // Publicar proyecto nuevo
    fireEvent.change(screen.getByTestId('input-titulo-tarea'), {
      target: { value: 'Maqueta de geometría' },
    });
    fireEvent.change(screen.getByTestId('select-tipo-tarea'), {
      target: { value: 'PROYECTO' },
    });
    fireEvent.change(screen.getByTestId('input-descripcion-tarea'), {
      target: { value: 'Construir cuerpos geométricos con medidas reales.' },
    });
    fireEvent.click(screen.getByTestId('boton-publicar-tarea'));

    await waitFor(() => {
      expect(screen.getByText('Maqueta de geometría')).toBeInTheDocument();
      expect(screen.getByTestId('aviso-exito-tareas')).toHaveTextContent(
        /publicada correctamente/i,
      );
    });

    // Abrir entregas de la tarea inicial 1 y calificar
    fireEvent.click(screen.getByTestId('boton-ver-entregas-tar-demo-1'));
    expect(screen.getByTestId('modal-entregas-docente')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('input-nota-entrega-ent-demo-1'), {
      target: { value: '9.5' },
    });
    fireEvent.change(
      screen.getByTestId('input-observacion-entrega-ent-demo-1'),
      {
        target: { value: 'Excelente procedimiento' },
      },
    );
    fireEvent.click(screen.getByTestId('boton-calificar-entrega-ent-demo-1'));

    await waitFor(() => {
      expect(screen.getByTestId('aviso-exito-tareas')).toHaveTextContent(
        /calificada con 9\.50/i,
      );
    });
  });

  it('el estudiante solo consulta: ve el estado y la nota, pero no puede entregar ni subir trabajos (RF-19, RF-20)', () => {
    render(
      <PantallaTareas
        rolActivo="ESTUDIANTE"
        nombreUsuario="ana.perez"
        omitirCargaRemota
      />,
    );

    expect(screen.getByTestId('vista-tareas-estudiante')).toBeInTheDocument();
    expect(screen.getByTestId('estado-entrega-tar-demo-1')).toHaveTextContent('Por calificar');
    expect(screen.getByTestId('sin-nota-tar-demo-1')).toHaveTextContent(/aún no registra la nota/i);
    expect(screen.getByTestId('estado-entrega-tar-demo-3')).toHaveTextContent(/Calificada · 9\.25 \/ 10/);
    expect(screen.queryByTestId('boton-abrir-entrega-tar-demo-1')).not.toBeInTheDocument();
    expect(screen.queryByText(/Entregar actividad/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('modal-entrega-estudiante')).not.toBeInTheDocument();
  });
});
