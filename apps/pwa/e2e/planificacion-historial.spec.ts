import { expect, test } from '@playwright/test';

test.describe('Observaciones resaltadas e historial inalterable (RF-14, RNF-09)', () => {
  test('docente resuelve observación resaltada y consulta historial de documento único', async ({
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

    await page.route('**/api/academico/planificaciones', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'plan-hist-1',
            asignacionId: 'cur-1-mat-1',
            unidad: 3,
            titulo: 'Sistemas lineales v3',
            estado: 'CON_OBSERVACIONES',
            datosInformativos: {
              cursoNombre: '8vo EGB A',
              materiaNombre: 'Matemáticas',
              docenteNombre: 'Hugo Arias',
              trimestre: 2,
              fechaInicio: '2026-12-01',
              fechaFin: '2026-12-18',
              objetivoAprendizaje: 'Resolver sistemas 2x2.',
              ejesTransversales: 'Pensamiento lógico',
              estandarAprendizaje: 'E.M.4.2',
              adaptacionesDua: 'Apoyo gráfico',
            },
            semanas: [],
            observaciones: [
              {
                id: 'obs-hist-1',
                planificacionId: 'plan-hist-1',
                autorUsuarioId: 'admin-1',
                campo: 'objetivoAprendizaje',
                texto: 'Incluir método gráfico en el objetivo.',
                resuelta: false,
                version: 1,
              },
            ],
            version: 3,
          },
        ]),
      });
    });

    await page.route('**/api/academico/auditoria**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'aud-1',
            entidad: 'PLANIFICACION',
            entidadId: 'plan-hist-1',
            accion: 'APROBACION',
            valorAnterior: { estado: 'EN_REVISION', version: 1 },
            valorNuevo: { estado: 'APROBADA', version: 2 },
            usuarioId: 'vicerrector.perez',
            ocurridoEn: '2026-12-14T15:00:00Z',
          },
          {
            id: 'aud-2',
            entidad: 'PLANIFICACION',
            entidadId: 'plan-hist-1',
            accion: 'CAMBIO_APROBADA',
            valorAnterior: {
              estado: 'APROBADA',
              version: 2,
              documento: { titulo: 'Sistemas lineales v2' },
            },
            valorNuevo: {
              estado: 'APROBADA',
              version: 3,
              documento: { titulo: 'Sistemas lineales v3' },
            },
            usuarioId: 'hugo.arias',
            ocurridoEn: '2026-12-15T11:00:00Z',
          },
        ]),
      });
    });

    await page.goto('/');

    await page.getByRole('button', { name: 'Docente' }).click();
    await page.getByTestId('nav-item-planificaciones-erca').click();

    await expect(
      page.getByTestId('badge-observado-objetivoAprendizaje'),
    ).toBeVisible();
    await expect(
      page.getByTestId('panel-historial-planificacion'),
    ).toContainText('v3');
    await expect(
      page.getByTestId('lista-eventos-historial-plan'),
    ).toContainText('vicerrector.perez');

    await page.getByTestId('btn-resolver-observacion-obs-hist-1').click();
    await expect(
      page.getByTestId('badge-observado-objetivoAprendizaje'),
    ).not.toBeVisible();
    await expect(
      page.getByTestId('resumen-observaciones-pendientes'),
    ).toContainText('0 pendientes · 1 resueltas');
  });
});
