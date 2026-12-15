import { expect, test } from '@playwright/test';

test.describe('Pantalla de valoración de logros (RF-24)', () => {
  test('docente consulta el consolidado por niveles y detecta trimestre sin notas', async ({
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

    await page.route(
      '**/api/academico/reportes/valoracion-logros**',
      async (route) => {
        const url = new URL(route.request().url());
        const trimestre = Number(url.searchParams.get('trimestre') ?? '1');
        const cuerpo =
          trimestre === 2
            ? {
                asignacionId: 'cur-1-mat-1',
                trimestre: 2,
                niveles: {
                  DOMINAN: { cantidad: 0, porcentaje: 0 },
                  ALCANZAN: { cantidad: 0, porcentaje: 0 },
                  INICIADO: { cantidad: 0, porcentaje: 0 },
                  NO_INICIADO: { cantidad: 0, porcentaje: 0 },
                  RETIRADOS_O_SIN_NOTA: { cantidad: 20, porcentaje: 100 },
                },
                total: 20,
                promedioCurso: null,
                conRefuerzo: 0,
                aprobados: 0,
                enRiesgo: 0,
                sinDatos: true,
              }
            : {
                asignacionId: 'cur-1-mat-1',
                trimestre: 1,
                niveles: {
                  DOMINAN: { cantidad: 7, porcentaje: 35 },
                  ALCANZAN: { cantidad: 8, porcentaje: 40 },
                  INICIADO: { cantidad: 3, porcentaje: 15 },
                  NO_INICIADO: { cantidad: 1, porcentaje: 5 },
                  RETIRADOS_O_SIN_NOTA: { cantidad: 1, porcentaje: 5 },
                },
                total: 20,
                promedioCurso: 8.15,
                conRefuerzo: 4,
                aprobados: 15,
                enRiesgo: 4,
                sinDatos: false,
              };

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(cuerpo),
        });
      },
    );

    await page.goto('/');

    await page.getByRole('button', { name: 'Docente' }).click();
    await page.getByTestId('nav-item-valoracion-logros').click();
    await expect(
      page.getByTestId('pantalla-valoracion-logros'),
    ).toBeVisible();
    await expect(page.getByTestId('kpi-valoracion-promedio')).toContainText(
      '8.15',
    );
    await expect(page.getByTestId('nivel-logro-DOMINAN')).toContainText('35%');

    await page.getByTestId('select-trimestre-valoracion').selectOption('2');
    await expect(
      page.getByTestId('aviso-sin-datos-valoracion'),
    ).toBeVisible();
  });
});
