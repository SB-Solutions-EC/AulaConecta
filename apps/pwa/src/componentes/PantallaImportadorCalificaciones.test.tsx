import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorHttpApi } from '../api/clienteHttp';
import {
  MIME_XLSX,
  TAMANO_MAXIMO_EXCEL_BYTES,
} from '../api/importacionCalificacionesApi';
import {
  PantallaImportadorCalificaciones,
  calcularResumenVistaPrevia,
  evaluarFilaCalificacion,
  parsearValorNota,
  validarArchivoCalificaciones,
} from './PantallaImportadorCalificaciones';

describe('PantallaImportadorCalificaciones (RF-26, RF-27)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('valida archivos, interpreta decimales/INCOMPLETA y detecta prefijos de fórmula', () => {
    expect(
      validarArchivoCalificaciones(
        new File(['datos'], 'notas.csv', { type: 'text/csv' }),
      ),
    ).toMatch(/\.xlsx/i);

    expect(
      validarArchivoCalificaciones(new File([], 'vacio.xlsx', { type: MIME_XLSX })),
    ).toMatch(/vacío/i);

    const archivoGrande = new File(['x'], 'grande.xlsx', { type: MIME_XLSX });
    Object.defineProperty(archivoGrande, 'size', {
      value: TAMANO_MAXIMO_EXCEL_BYTES + 1,
    });
    expect(validarArchivoCalificaciones(archivoGrande)).toMatch(/2 MB/i);

    expect(
      validarArchivoCalificaciones(
        new File(['PK'], 'libreta.xlsx', { type: MIME_XLSX }),
      ),
    ).toBeNull();

    expect(parsearValorNota('8,75')).toEqual({ valor: 8.75, invalido: false });
    expect(parsearValorNota('INCOMPLETA')).toEqual({
      valor: null,
      invalido: false,
    });
    expect(parsearValorNota('11.5')).toEqual({ valor: null, invalido: true });

    const valida = evaluarFilaCalificacion(2, [
      'Ana Pérez',
      '9,0',
      '9,5',
      '',
      '9,0',
      '9,2',
    ]);
    expect(valida.advertencia).toBeUndefined();
    expect(valida.estandar).toBe('DA');

    const formula = evaluarFilaCalificacion(3, [
      '=SUM(1,1)',
      '8',
      '8',
      '',
      '8',
      '8',
    ]);
    expect(formula.advertencia).toMatch(/fórmula/i);

    const resumen = calcularResumenVistaPrevia([valida, formula]);
    expect(resumen.total).toBe(2);
    expect(resumen.validas).toBe(1);
    expect(resumen.conAdvertencia).toBe(1);
    expect(resumen.promedioEstimado).not.toBeNull();
  });

  it('muestra vista previa tras seleccionar .xlsx, confirma importación y lista errores por fila', async () => {
    const importarMock = vi.fn().mockResolvedValue({
      totalFilas: 2,
      importados: 1,
      errores: [{ fila: 3, mensaje: 'Nota de examen fuera de rango.' }],
    });
    const exportarMock = vi.fn();

    const previsualizarMock = vi.fn().mockResolvedValue([
      evaluarFilaCalificacion(2, ['Luis Vega', '8.5', '8.5', '', '8.0', '9.0']),
      evaluarFilaCalificacion(3, ['Camila Paz', '8.0', '12.0', '', '8.0', '8.0']),
    ]);

    render(
      <PantallaImportadorCalificaciones
        omitirCargaRemota
        servicioImportacion={{
          importarCalificaciones: importarMock,
          exportarCalificaciones: exportarMock,
        }}
        previsualizarArchivo={previsualizarMock}
      />,
    );

    const archivoValido = new File(['PK'], 'notas-8vo.xlsx', {
      type: MIME_XLSX,
    });
    fireEvent.change(screen.getByTestId('input-archivo-calificaciones'), {
      target: { files: [archivoValido] },
    });

    await waitFor(() => {
      expect(
        screen.getByTestId('vista-previa-calificaciones'),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByTestId('archivo-seleccionado-calificaciones'),
    ).toHaveTextContent('notas-8vo.xlsx');
    expect(screen.getByText('Luis Vega')).toBeInTheDocument();
    expect(screen.getByText('Camila Paz')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('select-trimestre-import-calif'), {
      target: { value: '2' },
    });
    fireEvent.click(screen.getByTestId('btn-confirmar-importacion-calif'));

    await waitFor(() => {
      expect(importarMock).toHaveBeenCalledWith(
        'demo-curso-1-demo-mat-1',
        2,
        archivoValido,
      );
      expect(
        screen.getByTestId('resultado-importacion-calificaciones'),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByTestId('errores-importacion-calificaciones'),
    ).toHaveTextContent('Fila 3: Nota de examen fuera de rango.');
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
        omitirCargaRemota
        servicioImportacion={{
          importarCalificaciones: vi.fn(),
          exportarCalificaciones: exportarMock,
        }}
      />,
    );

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

  it('rechaza un archivo con extensión distinta a .xlsx en el selector', async () => {
    render(<PantallaImportadorCalificaciones omitirCargaRemota />);

    const archivoCsv = new File(['a,b'], 'notas.csv', { type: 'text/csv' });
    fireEvent.change(screen.getByTestId('input-archivo-calificaciones'), {
      target: { files: [archivoCsv] },
    });

    await waitFor(() => {
      expect(
        screen.getByTestId('error-archivo-calificaciones'),
      ).toHaveTextContent(/\.xlsx/i);
    });
  });
});
