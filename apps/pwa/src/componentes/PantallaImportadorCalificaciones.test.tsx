import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorHttpApi } from '../api/clienteHttp';
import {
  MIME_XLSX,
  TAMANO_MAXIMO_EXCEL_BYTES,
  type ResultadoImportacionCalificaciones,
} from '../api/importacionCalificacionesApi';
import {
  PantallaImportadorCalificaciones,
  validarArchivoCalificaciones,
} from './PantallaImportadorCalificaciones';

const clases = () =>
  Promise.resolve([{ asignacionId: 'asig-1', nombre: '9no EGB A · Matemática' }]);

const respuesta = (
  cambios: Partial<ResultadoImportacionCalificaciones> = {},
): ResultadoImportacionCalificaciones => ({
  hojas: ['ANOVENO'],
  hoja: 'ANOVENO',
  totalFilas: 2,
  importados: 1,
  actualizados: 0,
  sinCambios: 0,
  errores: [{ fila: 8, mensaje: 'La celda U8 no es una nota de 0 a 10.' }],
  filas: [
    {
      fila: 7,
      nombreHoja: 'VEGA LUIS',
      estudiante: 'Vega Luis Inventado',
      notaFinal: 8.75,
      cualitativo: 'B+',
      notaLibro: 9,
      notaAnterior: null,
      advertencia: 'El libro dice 9 y con sus notas sale 8.75.',
      error: null,
    },
    {
      fila: 8,
      nombreHoja: 'PAZ CAMILA',
      estudiante: 'Paz Camila',
      notaFinal: null,
      cualitativo: null,
      notaLibro: null,
      notaAnterior: null,
      advertencia: null,
      error: 'La celda U8 no es una nota de 0 a 10.',
    },
  ],
  ...cambios,
});

const libro = new File(['PK'], 'calificaciones.xlsx', { type: MIME_XLSX });
const elegirLibro = async () => {
  await waitFor(() => {
    expect(screen.getByTestId('select-asignacion-import-calif')).toHaveValue(
      'asig-1',
    );
  });
  fireEvent.change(screen.getByTestId('input-archivo-calificaciones'), {
    target: { files: [libro] },
  });
};

describe('PantallaImportadorCalificaciones (RF-26, RF-27)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('valida la extensión y el tamaño del libro', () => {
    expect(validarArchivoCalificaciones(libro)).toBeNull();
    expect(
      validarArchivoCalificaciones(new File(['a'], 'notas.csv')),
    ).toMatch(/\.xlsx/);
    expect(
      validarArchivoCalificaciones(
        new File([new Uint8Array(TAMANO_MAXIMO_EXCEL_BYTES + 1)], 'g.xlsx'),
      ),
    ).toMatch(/2 MB/);
  });

  it('revisa en el servidor sin guardar y guarda solo al confirmar', async () => {
    const importar = vi.fn().mockResolvedValue(respuesta());
    render(
      <PantallaImportadorCalificaciones
        cargarClases={clases}
        servicioImportacion={{
          importarCalificaciones: importar,
          exportarCalificaciones: vi.fn(),
        }}
      />,
    );

    await elegirLibro();
    await waitFor(() => {
      expect(
        screen.getByTestId('vista-previa-calificaciones'),
      ).toHaveTextContent('Vega Luis Inventado');
    });
    expect(screen.getByText(/El libro dice 9/)).toBeInTheDocument();
    expect(screen.getByText('En el libro: VEGA LUIS')).toBeInTheDocument();
    expect(importar).toHaveBeenLastCalledWith('asig-1', 1, libro, {
      hoja: undefined,
      soloRevisar: true,
    });

    fireEvent.click(screen.getByTestId('btn-confirmar-importacion-calif'));
    await waitFor(() => {
      expect(
        screen.getByTestId('errores-importacion-calificaciones'),
      ).toHaveTextContent('Fila 8: La celda U8');
    });
    expect(importar).toHaveBeenLastCalledWith('asig-1', 1, libro, {
      hoja: undefined,
    });
  });

  it('con varias hojas pide elegir una antes de permitir guardar', async () => {
    const hojas = ['ANOVENO', 'DECIMO A'];
    const importar = vi.fn().mockImplementation((_a, _t, _f, opciones) =>
      Promise.resolve(
        opciones.hoja
          ? respuesta({ hojas, hoja: opciones.hoja })
          : respuesta({ hojas, hoja: null, importados: 0, filas: [] }),
      ),
    );
    render(
      <PantallaImportadorCalificaciones
        cargarClases={clases}
        servicioImportacion={{
          importarCalificaciones: importar,
          exportarCalificaciones: vi.fn(),
        }}
      />,
    );

    await elegirLibro();
    const selector = await screen.findByTestId('select-hoja-import-calif');
    expect(
      screen.getByTestId('btn-confirmar-importacion-calif'),
    ).toBeDisabled();

    fireEvent.change(selector, { target: { value: 'ANOVENO' } });
    await waitFor(() => {
      expect(
        screen.getByTestId('btn-confirmar-importacion-calif'),
      ).toBeEnabled();
    });
  });

  it('avisa cuando el docente no tiene clases', async () => {
    render(
      <PantallaImportadorCalificaciones
        cargarClases={() => Promise.resolve([])}
      />,
    );
    expect(
      await screen.findByTestId('sin-clases-import-calif'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('btn-exportar-calificaciones')).toBeDisabled();
  });

  it('exporta notas a Excel (RF-26) y muestra alerta si el servidor responde 403', async () => {
    const createObjectUrlSpy = vi.fn().mockReturnValue('blob:mock-xlsx');
    const revokeObjectUrlSpy = vi.fn();
    vi.stubGlobal('URL', {
      createObjectURL: createObjectUrlSpy,
      revokeObjectURL: revokeObjectUrlSpy,
    });

    const exportarMock = vi
      .fn()
      .mockResolvedValueOnce({
        blob: new Blob(['PK'], { type: MIME_XLSX }),
        nombreArchivo: 'calificaciones-8voA-t1.xlsx',
      })
      .mockRejectedValueOnce(
        new ErrorHttpApi(403, 'PROHIBIDO', 'Solo el docente asignado exporta.'),
      );

    render(
      <PantallaImportadorCalificaciones
        cargarClases={clases}
        servicioImportacion={{
          importarCalificaciones: vi.fn(),
          exportarCalificaciones: exportarMock,
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('btn-exportar-calificaciones')).toBeEnabled();
    });
    fireEvent.click(screen.getByTestId('btn-exportar-calificaciones'));
    await waitFor(() => {
      expect(
        screen.getByTestId('exito-exportacion-calificaciones'),
      ).toHaveTextContent('calificaciones-8voA-t1.xlsx');
    });

    fireEvent.click(screen.getByTestId('btn-exportar-calificaciones'));
    await waitFor(() => {
      expect(
        screen.getByTestId('error-operacion-calificaciones'),
      ).toHaveTextContent(/Solo el docente asignado exporta/i);
    });
  });
});
