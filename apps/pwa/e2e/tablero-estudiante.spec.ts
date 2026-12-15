import { expect, test } from '@playwright/test';

test.describe('Tablero, horario y calendario del estudiante (RF-28, RF-37)', () => {
  test('estudiante ve KPIs, alerta < 7.00, horario semanal y representante envía estudianteId', async ({
    page,
  }) => {
    const consultasEstudiante: string[] = [];

    await page.route('**/api/*/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'UP' }),
      });
    });

    await page.route('**/api/academico/reportes/mi-tablero**', async (route) => {
      const url = new URL(route.request().url());
      const estudianteId = url.searchParams.get('estudianteId');
      if (estudianteId) {
        consultasEstudiante.push(estudianteId);
      }

      const cuerpo = estudianteId
        ? {
            estudianteId,
            promedioGeneral: 8.9,
            porcentajeAsistencia: 97.5,
            alertasPromedioBajo: [],
            calificaciones: [
              {
                id: 'cal-rep-1',
                asignacionId: 'asig-1',
                materia: 'Lengua y Literatura',
                trimestre: 1,
                notaFinal: 8.9,
                cualitativo: 'B+',
              },
            ],
            horario: [
              {
                id: 'bh-rep-1',
                dia: 2,
                hora: 'h1',
                materia: 'Lengua y Literatura',
              },
            ],
            actividadesProximas: [],
          }
        : {
            estudianteId: 'est-auth-1',
            promedioGeneral: 7.85,
            porcentajeAsistencia: 93.0,
            alertasPromedioBajo: [{ materia: 'Matemática', notaFinal: 6.2 }],
            calificaciones: [
              {
                id: 'cal-1',
                asignacionId: 'asig-mat',
                materia: 'Matemática',
                trimestre: 1,
                notaFinal: 6.2,
                cualitativo: 'C+',
              },
            ],
            horario: [
              {
                id: 'bh-1',
                dia: 1,
                hora: 'h1',
                materia: 'Matemática',
                aula: 'Aula 8A',
              },
            ],
            actividadesProximas: [
              {
                id: 'act-1',
                titulo: 'Examen trimestral de álgebra',
                tipo: 'PRUEBA',
                materia: 'Matemática',
                fechaEntrega: '2026-12-12',
              },
            ],
          };

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(cuerpo),
      });
    });

    await page.goto('/');

    await page.getByRole('button', { name: 'Estudiante' }).click();
    await page.getByTestId('nav-item-seguimiento-estudiantil').click();

    await expect(
      page.getByTestId('pantalla-tablero-estudiante'),
    ).toBeVisible();
    await expect(page.getByTestId('alerta-promedio-bajo')).toContainText(
      'Matemática: 6.20',
    );
    await expect(page.getByTestId('kpi-est-promedio')).toContainText('7.85');
    await expect(
      page.getByTestId('horario-semanal-estudiante'),
    ).toContainText('Matemática');
    await expect(
      page.getByTestId('calendario-actividades-estudiante'),
    ).toContainText('Examen trimestral de álgebra');

    await page.getByRole('button', { name: 'Representante' }).click();
    await expect(
      page.getByTestId('select-representado-tablero'),
    ).toBeVisible();
    await expect(page.getByTestId('estado-sin-alertas-est')).toBeVisible();
    expect(consultasEstudiante.length).toBeGreaterThan(0);
  });
});
