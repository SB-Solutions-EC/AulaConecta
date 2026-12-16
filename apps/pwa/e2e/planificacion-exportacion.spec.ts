import { expect, test } from '@playwright/test';

test.describe('Exportación oficial a Word/PDF y verificación de formato (RF-15)', () => {
  test('verifica los 5 criterios del formato oficial y descarga Word (.docx) y PDF', async ({
    page,
  }) => {
    const formatosSolicitados: string[] = [];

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

    await page.route('**/api/academico/auditoria**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      });
    });

    await page.route('**/api/academico/planificaciones', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'plan-exp-1',
            asignacionId: 'cur-1-mat-1',
            unidad: 1,
            titulo: 'Números enteros y aplicaciones',
            estado: 'APROBADA',
            datosInformativos: {
              cursoNombre: '8vo EGB A',
              materiaNombre: 'Matemáticas',
              docenteNombre: 'Hugo Arias',
              trimestre: 1,
              fechaInicio: '2026-09-07',
              fechaFin: '2026-10-16',
              objetivoAprendizaje: 'Resolver operaciones con enteros.',
              ejesTransversales: 'Pensamiento lógico',
              estandarAprendizaje: 'E.M.4.1',
              adaptacionesDua: 'Apoyo visual',
            },
            semanas: [
              {
                id: 'sem-exp-1',
                planificacionId: 'plan-exp-1',
                numero: 1,
                inicio: '2026-09-07',
                fin: '2026-09-11',
                contenido: {
                  destrezas: 'M.4.1.1',
                  experiencia: 'Recta numérica física',
                  reflexion: 'Preguntas sobre temperatura',
                  conceptualizacion: 'Valor absoluto y orden',
                  aplicacion: 'Taller de ejercicios',
                  recursos: 'Cartillas',
                  indicadoresEvaluacion: 'Ordena números enteros',
                },
                version: 1,
              },
            ],
            version: 2,
          },
        ]),
      });
    });

    await page.route(
      '**/api/academico/planificaciones/*/exportar**',
      async (route) => {
        const url = new URL(route.request().url());
        const formato = url.searchParams.get('formato') ?? 'docx';
        formatosSolicitados.push(formato);
        const esPdf = formato === 'pdf';
        await route.fulfill({
          status: 200,
          headers: {
            'Content-Disposition': `attachment; filename="planificacion-oficial.${formato}"`,
          },
          contentType: esPdf
            ? 'application/pdf'
            : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          body: esPdf ? '%PDF-1.4\n' : 'PK\x03\x04',
        });
      },
    );

    await page.goto('/');

    await page.getByRole('button', { name: 'Docente' }).click();
    await page.getByTestId('nav-item-planificaciones-erca').click();

    await expect(
      page.getByTestId('panel-exportacion-planificacion'),
    ).toBeVisible();
    await expect(
      page.getByTestId('verificacion-formato-oficial'),
    ).toContainText('5/5 criterios cumplidos');

    await page.getByTestId('btn-toggle-vista-previa-oficial').click();
    await expect(
      page.getByTestId('vista-previa-plantilla-oficial'),
    ).toContainText('Vicerrectorado');

    await page.getByTestId('btn-exportar-plan-docx').click();
    await expect(page.getByTestId('exito-planificacion')).toContainText(
      'planificacion-oficial.docx',
    );

    await page.getByTestId('btn-exportar-plan-pdf').click();
    await expect(page.getByTestId('exito-planificacion')).toContainText(
      'planificacion-oficial.pdf',
    );

    expect(formatosSolicitados).toEqual(['docx', 'pdf']);
  });
});
