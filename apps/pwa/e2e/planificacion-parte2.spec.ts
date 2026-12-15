import { expect, test } from '@playwright/test';

test.describe('Formulario de planificación — Parte 2 ERCA y autoguardado (RF-09)', () => {
  test('docente agrega actividades ERCA semanales y verifica guardado automático de borrador', async ({
    page,
  }) => {
    let autoguardados = 0;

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
      if (route.request().method() === 'PUT') {
        autoguardados += 1;
        const cuerpo = route.request().postDataJSON() as {
          titulo: string;
          datosInformativos: Record<string, unknown>;
          semanas?: unknown[];
          version: number;
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'plan-1',
            asignacionId: 'cur-1-mat-1',
            unidad: 1,
            titulo: cuerpo.titulo,
            estado: 'BORRADOR',
            datosInformativos: cuerpo.datosInformativos,
            semanas: cuerpo.semanas ?? [],
            version: cuerpo.version + 1,
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'plan-1',
            asignacionId: 'cur-1-mat-1',
            unidad: 1,
            titulo: 'Números enteros y ecuaciones',
            estado: 'BORRADOR',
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
            semanas: [],
            version: 1,
          },
        ]),
      });
    });

    await page.goto('/');

    await page.getByRole('button', { name: 'Docente' }).click();
    await page.getByTestId('nav-item-planificaciones-erca').click();
    await expect(page.getByTestId('tabla-semanas-erca')).toBeVisible();

    await page
      .getByTestId('textarea-semana-1-experiencia')
      .fill('Dinámica con balanza numérica');
    await page
      .getByTestId('textarea-semana-1-reflexion')
      .fill('Preguntas sobre equivalencias');
    await page
      .getByTestId('textarea-semana-1-conceptualizacion')
      .fill('Propiedades de la igualdad');
    await page
      .getByTestId('textarea-semana-1-aplicacion')
      .fill('Ejercicios en equipos');

    await expect(
      page.getByTestId('progreso-erca-semana-1'),
    ).toContainText('4/4 fases ERCA');

    await expect(page.getByTestId('estado-autoguardado-plan')).toContainText(
      /Borrador guardado automáticamente/i,
    );
    expect(autoguardados).toBeGreaterThan(0);
  });
});
