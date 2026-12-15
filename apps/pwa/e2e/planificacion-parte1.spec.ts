import { expect, test } from '@playwright/test';

test.describe('Formulario de planificación — Parte 1 (RF-09)', () => {
  test('docente completa los datos informativos y guarda una planificación en Borrador', async ({
    page,
  }) => {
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

    await page.route('**/api/academico/planificaciones**', async (route) => {
      if (route.request().method() === 'POST') {
        const cuerpo = route.request().postDataJSON() as {
          asignacionId: string;
          unidad: number;
          titulo: string;
          datosInformativos: Record<string, unknown>;
        };
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'plan-creada-1',
            asignacionId: cuerpo.asignacionId,
            unidad: cuerpo.unidad,
            titulo: cuerpo.titulo,
            estado: 'BORRADOR',
            datosInformativos: cuerpo.datosInformativos,
            version: 1,
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      });
    });

    await page.goto('/');

    await page.getByRole('button', { name: 'Docente' }).click();
    await page.getByTestId('nav-item-planificaciones-erca').click();
    await expect(page.getByTestId('pantalla-planificacion')).toBeVisible();

    await page.getByTestId('input-plan-unidad').fill('4');
    await page
      .getByTestId('input-plan-titulo')
      .fill('Ecuaciones e inecuaciones lineales');
    await page
      .getByTestId('textarea-plan-objetivo')
      .fill('Modelar problemas reales con inecuaciones de primer grado.');
    await page
      .getByTestId('input-plan-ejes')
      .fill('Pensamiento lógico y ciudadanía');
    await page
      .getByTestId('textarea-plan-estandar')
      .fill('E.M.4.1.2. Resuelve ecuaciones e inecuaciones.');
    await page
      .getByTestId('textarea-plan-dua')
      .fill('Guías visuales y rúbricas graduadas.');

    await page.getByTestId('btn-guardar-planificacion').click();

    await expect(page.getByTestId('exito-planificacion')).toContainText(
      'Ecuaciones e inecuaciones lineales',
    );
    await expect(page.getByTestId('lista-planificaciones')).toContainText(
      'Ecuaciones e inecuaciones lineales',
    );
  });
});
