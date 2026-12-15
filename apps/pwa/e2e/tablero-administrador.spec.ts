import { expect, test } from '@playwright/test';

test.describe('Tablero del Administrador (RF-25)', () => {
  test('el administrador visualiza KPIs, los 3 gráficos SVG, cambia año lectivo y otros roles reciben 403', async ({
    page,
  }) => {
    await page.route('**/api/*/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'UP' }),
      });
    });

    await page.route('**/api/academico/anios-lectivos**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'anio-2026',
            nombre: '2026 - 2027',
            inicio: '2026-09-01',
            fin: '2027-06-30',
            activo: true,
            version: 1,
          },
          {
            id: 'anio-2025',
            nombre: '2025 - 2026',
            inicio: '2025-09-01',
            fin: '2026-06-30',
            activo: false,
            version: 1,
          },
        ]),
      });
    });

    await page.route(
      '**/api/academico/reportes/tablero-institucional**',
      async (route) => {
        const url = new URL(route.request().url());
        const anio = url.searchParams.get('anioLectivoId');
        const cuerpo =
          anio === 'anio-2025'
            ? {
                totalEstudiantes: 150,
                promedioGeneral: 7.95,
                porcentajeAsistencia: 91.5,
                planificacionesPendientes: 0,
                cursos: [
                  {
                    cursoId: 'c-prev-1',
                    nombre: '8vo EGB A',
                    promedio: 7.95,
                    enRiesgo: 4,
                  },
                ],
              }
            : {
                totalEstudiantes: 210,
                promedioGeneral: 8.42,
                porcentajeAsistencia: 95.3,
                planificacionesPendientes: 6,
                cursos: [
                  {
                    cursoId: 'c1',
                    nombre: '8vo EGB A',
                    promedio: 9.1,
                    enRiesgo: 1,
                  },
                  {
                    cursoId: 'c2',
                    nombre: '9no EGB B',
                    promedio: 6.75,
                    enRiesgo: 5,
                  },
                ],
              };

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(cuerpo),
        });
      },
    );

    await page.goto('/');

    await page.getByTestId('nav-item-tablero-administrador').click();
    await expect(
      page.getByTestId('pantalla-tablero-administrador'),
    ).toBeVisible();

    await expect(page.getByTestId('kpi-tablero-estudiantes')).toContainText(
      '210',
    );
    await expect(page.getByTestId('kpi-tablero-promedio')).toContainText(
      '8.42',
    );
    await expect(page.getByTestId('kpi-tablero-asistencia')).toContainText(
      '95.3%',
    );
    await expect(page.getByTestId('kpi-tablero-planificaciones')).toContainText(
      '6',
    );

    await expect(page.getByTestId('grafico-promedio-cursos')).toBeVisible();
    await expect(page.getByTestId('grafico-distribucion-cursos')).toBeVisible();
    await expect(page.getByTestId('grafico-riesgo-cursos')).toBeVisible();

    await page.getByTestId('select-anio-tablero').selectOption('anio-2025');
    await expect(page.getByTestId('kpi-tablero-estudiantes')).toContainText(
      '150',
    );

    await page.getByRole('button', { name: 'Docente' }).click();
    await expect(page.getByTestId('vista-acceso-denegado')).toContainText(
      /Sin permisos para Tablero del Administrador/i,
    );
  });
});
