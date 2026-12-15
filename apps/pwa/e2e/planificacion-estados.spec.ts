import { expect, test } from '@playwright/test';

test.describe('Flujo de estados de planificación y envío a revisión (RF-10, RF-11)', () => {
  test('docente envía borrador a revisión y administrador la aprueba', async ({
    page,
  }) => {
    let estadoActual: 'BORRADOR' | 'EN_REVISION' | 'APROBADA' = 'BORRADOR';
    let versionActual = 1;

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
      id: 'plan-1',
      asignacionId: 'cur-1-mat-1',
      unidad: 1,
      titulo: 'Números enteros y ecuaciones',
      estado: estadoActual,
      datosInformativos: {
        cursoNombre: '8vo EGB A',
        materiaNombre: 'Matemáticas',
        trimestre: 1,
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
          planificacionId: 'plan-1',
          numero: 1,
          inicio: '2026-09-07',
          fin: '2026-09-11',
          contenido: {
            destrezas: 'M.4.1.10',
            experiencia: 'Balanza interactiva',
            reflexion: 'Equivalencia',
            conceptualizacion: 'Despeje',
            aplicacion: 'Taller grupal',
            recursos: 'Guía',
            indicadoresEvaluacion: 'Resuelve ecuaciones',
          },
          version: 1,
        },
      ],
      version: versionActual,
    });

    await page.route('**/api/academico/planificaciones/*/estado', async (route) => {
      const cuerpo = route.request().postDataJSON() as {
        estado: 'BORRADOR' | 'EN_REVISION' | 'APROBADA';
        version: number;
      };
      estadoActual = cuerpo.estado;
      versionActual = cuerpo.version + 1;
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

    await page.getByRole('button', { name: 'Docente' }).click();
    await page.getByTestId('nav-item-planificaciones-erca').click();
    await expect(
      page.getByTestId('flujo-estados-planificacion'),
    ).toBeVisible();

    await page.getByTestId('btn-transicion-EN_REVISION').click();
    await expect(
      page.getByTestId('confirmacion-cambio-estado'),
    ).toBeVisible();
    await page.getByTestId('btn-confirmar-cambio-estado').click();

    await expect(page.getByTestId('aviso-plan-solo-lectura')).toBeVisible();

    await page.getByRole('button', { name: 'Administrador (Vicerrector)' }).click();
    await page.getByTestId('btn-transicion-APROBADA').click();
    await page.getByTestId('btn-confirmar-cambio-estado').click();

    await expect(page.getByTestId('exito-planificacion')).toContainText(
      /Aprobada/i,
    );
  });
});
