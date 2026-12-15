import { expect, test } from '@playwright/test';

test.describe('Pantalla de hoja de estándares DA/AA/PA/NA (RF-23)', () => {
  test('docente consulta la distribución automática de estándares por trimestre', async ({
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

    await page.route('**/api/academico/reportes/estandares**', async (route) => {
      const url = new URL(route.request().url());
      const trimestre = Number(url.searchParams.get('trimestre') ?? '1');
      const cuerpo =
        trimestre === 2
          ? {
              asignacionId: 'cur-1-mat-1',
              trimestre: 2,
              totalEstudiantes: 20,
              distribucion: { DA: 10, AA: 6, PA: 3, NA: 1 },
            }
          : {
              asignacionId: 'cur-1-mat-1',
              trimestre: 1,
              totalEstudiantes: 20,
              distribucion: { DA: 6, AA: 8, PA: 4, NA: 2 },
            };

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(cuerpo),
      });
    });

    await page.goto('/');

    await page.getByRole('button', { name: 'Docente' }).click();
    await page.getByTestId('nav-item-hoja-estandares').click();
    await expect(page.getByTestId('pantalla-estandares')).toBeVisible();
    await expect(page.getByTestId('resumen-cumplen-estandar')).toContainText(
      '14 (70.0%)',
    );

    await page.getByTestId('select-trimestre-estandares').selectOption('2');
    await expect(page.getByTestId('tarjeta-estandar-DA')).toContainText('50.0%');
    await expect(page.getByTestId('resumen-cumplen-estandar')).toContainText(
      '16 (80.0%)',
    );
  });
});
