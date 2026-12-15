import { expect, test } from '@playwright/test';

test.describe('Bandeja de revisión y observaciones por campo (RF-12, RF-13)', () => {
  test('administrador observa un campo, ve su resaltado y devuelve la planificación con observaciones', async ({
    page,
  }) => {
    let estadoActual: 'EN_REVISION' | 'CON_OBSERVACIONES' = 'EN_REVISION';
    const observaciones: Array<Record<string, unknown>> = [];

    await page.route('**/api/*/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'UP' }),
      });
    });

    await page.route('**/api/academico/cursos**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'cur-1',
            anioLectivoId: 'anio-1',
            nivel: '8vo EGB',
            paralelo: 'A',
            version: 1,
          },
        ]),
      });
    });

    await page.route('**/api/academico/materias**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'mat-1',
            codigo: 'MAT',
            nombre: 'Matemáticas',
            area: 'Ciencias Exactas',
            version: 1,
          },
        ]),
      });
    });

    const planBase = () => ({
      id: 'plan-rev-1',
      asignacionId: 'cur-1-mat-1',
      unidad: 2,
      titulo: 'Funciones y gráficas',
      estado: estadoActual,
      datosInformativos: {
        cursoNombre: '8vo EGB A',
        materiaNombre: 'Matemáticas',
        docenteNombre: 'Hugo Arias',
        trimestre: 1,
        fechaInicio: '2026-10-01',
        fechaFin: '2026-10-20',
        objetivoAprendizaje: 'Graficar funciones lineales.',
        ejesTransversales: 'Pensamiento lógico',
        estandarAprendizaje: 'E.M.4.2',
        adaptacionesDua: 'Gráficos táctiles',
      },
      semanas: [],
      observaciones,
      version: 2,
    });

    await page.route(
      '**/api/academico/planificaciones/*/observaciones',
      async (route) => {
        const cuerpo = route.request().postDataJSON() as {
          campo: string;
          texto: string;
        };
        const nueva = {
          id: `obs-${observaciones.length + 1}`,
          planificacionId: 'plan-rev-1',
          autorUsuarioId: 'admin-1',
          campo: cuerpo.campo,
          texto: cuerpo.texto,
          resuelta: false,
          version: 1,
        };
        observaciones.push(nueva);
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify(nueva),
        });
      },
    );

    await page.route('**/api/academico/planificaciones/*/estado', async (route) => {
      const cuerpo = route.request().postDataJSON() as {
        estado: 'EN_REVISION' | 'CON_OBSERVACIONES';
      };
      estadoActual = cuerpo.estado;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(planBase()),
      });
    });

    await page.route('**/api/academico/planificaciones', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([planBase()]),
      });
    });

    await page.goto('/');

    await page.getByTestId('nav-item-planificaciones-erca').click();
    await expect(
      page.getByTestId('bandeja-revision-planificaciones'),
    ).toBeVisible();
    await expect(page.getByTestId('cola-revision-admin')).toContainText(
      'Funciones y gráficas',
    );

    await page
      .getByTestId('select-campo-observacion')
      .selectOption('objetivoAprendizaje');
    await page
      .getByTestId('textarea-texto-observacion')
      .fill('Especificar criterio de evaluación en el objetivo.');
    await page.getByTestId('btn-registrar-observacion').click();

    await expect(
      page.getByTestId('badge-observado-objetivoAprendizaje'),
    ).toBeVisible();

    await page.getByTestId('btn-transicion-CON_OBSERVACIONES').click();
    await page.getByTestId('btn-confirmar-cambio-estado').click();

    await expect(page.getByTestId('exito-planificacion')).toContainText(
      /Con observaciones/i,
    );
  });
});
