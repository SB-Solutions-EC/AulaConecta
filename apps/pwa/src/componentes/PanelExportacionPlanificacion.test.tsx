import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Planificacion } from '../api/planificacionesApi';
import {
  PanelExportacionPlanificacion,
  verificarFormatoPlantillaOficial,
} from './PanelExportacionPlanificacion';

const PLAN_APROBADA: Planificacion = {
  id: 'plan-apro-1',
  asignacionId: 'c1-m1',
  unidad: 1,
  titulo: 'Números enteros y ecuaciones',
  estado: 'APROBADA',
  datosInformativos: {
    cursoNombre: '8vo EGB A',
    materiaNombre: 'Matemática',
    docenteNombre: 'Hugo Arias',
    fechaInicio: '2026-09-07',
    fechaFin: '2026-10-16',
    objetivoAprendizaje: 'Resolver ecuaciones lineales.',
    ejesTransversales: 'Pensamiento lógico',
    estandarAprendizaje: 'E.M.4.1',
    adaptacionesDua: 'Apoyo visual',
  },
  semanas: [
    {
      id: 'sem-1',
      planificacionId: 'plan-apro-1',
      numero: 1,
      inicio: '2026-09-07',
      fin: '2026-09-11',
      contenido: {
        destrezas: 'M.4.1.10',
        experiencia: 'Balanza',
        reflexion: 'Equivalencias',
        conceptualizacion: 'Propiedades',
        aplicacion: 'Taller',
        recursos: 'Guía',
        indicadoresEvaluacion: 'Despeja incógnitas',
      },
      version: 1,
    },
  ],
  version: 2,
};

describe('PanelExportacionPlanificacion (T1216-C, RF-15)', () => {
  it('verifica los 5 criterios de la plantilla oficial según estado y contenido', () => {
    const ok = verificarFormatoPlantillaOficial(
      PLAN_APROBADA,
      PLAN_APROBADA.semanas ?? [],
    );
    expect(ok.cumplidos).toBe(5);
    expect(ok.aptoParaExportar).toBe(true);

    const borrador = verificarFormatoPlantillaOficial(
      { ...PLAN_APROBADA, estado: 'BORRADOR' },
      [],
    );
    expect(borrador.cumplidos).toBe(2);
    expect(borrador.aptoParaExportar).toBe(false);
  });

  it('deshabilita exportación en BORRADOR y exporta Word/PDF con vista previa en APROBADA', async () => {
    const alExportar = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <PanelExportacionPlanificacion
        planificacion={{ ...PLAN_APROBADA, estado: 'BORRADOR' }}
        semanas={[]}
        alExportar={alExportar}
      />,
    );

    expect(
      screen.getByTestId('aviso-exportacion-requiere-aprobacion'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('btn-exportar-plan-docx')).toBeDisabled();
    expect(screen.getByTestId('btn-exportar-plan-pdf')).toBeDisabled();

    rerender(
      <PanelExportacionPlanificacion
        planificacion={PLAN_APROBADA}
        semanas={PLAN_APROBADA.semanas ?? []}
        alExportar={alExportar}
      />,
    );

    fireEvent.click(screen.getByTestId('btn-toggle-vista-previa-oficial'));
    expect(
      screen.getByTestId('vista-previa-plantilla-oficial'),
    ).toHaveTextContent('Unidad Educativa Andoas');

    fireEvent.click(screen.getByTestId('btn-exportar-plan-docx'));
    fireEvent.click(screen.getByTestId('btn-exportar-plan-pdf'));

    await waitFor(() => {
      expect(alExportar).toHaveBeenCalledWith('docx');
      expect(alExportar).toHaveBeenCalledWith('pdf');
    });
  });
});
