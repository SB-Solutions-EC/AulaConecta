import { expect, test } from '@playwright/test';

test.describe('Vista del representante: notas, asistencia y calendario (RF-38)', () => {
  test('representante consulta notas, asistencia, calendario, cambia de representado y otro rol recibe 403', async ({
    page,
  }) => {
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
      const cuerpo =
        estudianteId === 'est-rep-2'
          ? {
              estudianteId: 'est-rep-2',
              promedioGeneral: 9.25,
              porcentajeAsistencia: 99.0,
              alertasPromedioBajo: [],
              calificaciones: [
                {
                  id: 'cal-2',
                  asignacionId: 'asig-fis',
                  materia: 'Física',
                  trimestre: 1,
                  notaFinal: 9.25,
                  cualitativo: 'A-',
                },
              ],
              horario: [
                {
                  id: 'bh-2',
                  dia: 3,
                  hora: 'h1',
                  materia: 'Física',
                  aula: 'Aula 10B',
                },
              ],
              actividadesProximas: [
                {
                  id: 'act-2',
                  titulo: 'Laboratorio de óptica',
                  tipo: 'PROYECTO',
                  materia: 'Física',
                  fechaEntrega: '2026-12-18',
                },
              ],
            }
          : {
              estudianteId: 'est-rep-1',
              promedioGeneral: 7.9,
              porcentajeAsistencia: 92.5,
              alertasPromedioBajo: [{ materia: 'Matemática', notaFinal: 6.3 }],
              calificaciones: [
                {
                  id: 'cal-1',
                  asignacionId: 'asig-mat',
                  materia: 'Matemática',
                  trimestre: 1,
                  notaFinal: 6.3,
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
                  titulo: 'Taller de refuerzo',
                  tipo: 'TAREA',
                  materia: 'Matemática',
                  fechaEntrega: '2026-12-16',
                },
              ],
            };

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(cuerpo),
      });
    });

    await page.route('**/api/academico/asistencias**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'asis-1',
            asignacionId: 'Matemática',
            matriculaId: 'mat-rep-1',
            fecha: '2026-12-12',
            estado: 'FALTA',
            justificacion: 'Reposo médico',
            estadoJustificacion: 'SOLICITADA',
            version: 1,
          },
        ]),
      });
    });

    await page.goto('/');

    await page.getByRole('button', { name: 'Representante' }).click();
    await page.getByTestId('nav-item-vista-representante').click();

    await expect(
      page.getByTestId('pantalla-vista-representante'),
    ).toBeVisible();
    await expect(page.getByTestId('alerta-rep-promedio-bajo')).toContainText(
      'Matemática: 6.30',
    );
    await expect(page.getByTestId('seccion-rep-asistencia')).toContainText(
      'Reposo médico',
    );
    await expect(page.getByTestId('seccion-rep-calendario')).toContainText(
      'Taller de refuerzo',
    );

    await page
      .getByTestId('select-representado-vista')
      .selectOption('est-rep-2');
    await expect(page.getByTestId('kpi-rep-promedio')).toContainText('9.25');
    await expect(page.getByTestId('estado-rep-sin-alertas')).toBeVisible();

    await page.getByRole('button', { name: 'Estudiante' }).click();
    await expect(page.getByTestId('vista-acceso-denegado')).toContainText(
      /Sin permisos para Vista del representante/i,
    );
  });
});
