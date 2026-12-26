import { expect, test } from '@playwright/test';
import { entrar, simularSesion } from './soporte/sesion';

test.describe('Vista de calendario a partir de la planificación (RF-16)', () => {
  test('el docente cambia a vista de calendario, abre vista mensual y revisa el detalle de una semana aprobada', async ({
    page,
  }) => {
    await simularSesion(page, ['DOCENTE']);

    await page.route('**/api/*/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'UP' }),
      });
    });

    await page.route('**/api/academico/planificaciones**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'plan-aprobada-1',
            asignacionId: 'asig-mat-1',
            unidad: 1,
            titulo: 'Ecuaciones lineales',
            estado: 'APROBADA',
            datosInformativos: {
              cursoNombre: '8vo EGB A',
              materiaNombre: 'Matemática',
              trimestre: 1,
              fechaInicio: '2026-12-01',
              fechaFin: '2026-12-11',
              objetivoAprendizaje: 'Resolver ecuaciones de primer grado.',
              ejesTransversales: 'Pensamiento lógico',
              estandarAprendizaje: 'E.M.4.1',
              adaptacionesDua: '',
            },
            semanas: [
              {
                id: 'sem-1',
                planificacionId: 'plan-aprobada-1',
                numero: 1,
                inicio: '2026-12-01',
                fin: '2026-12-04',
                contenido: {
                  destrezas: 'Despeje de variables',
                  experiencia: 'Balanza numérica',
                  reflexion: 'Diálogo guiado',
                  conceptualizacion: 'Propiedades de la igualdad',
                  aplicacion: 'Ejercicios de resolución',
                  recursos: 'Pizarra y cuaderno',
                  indicadoresEvaluacion: 'Resuelve ecuaciones correctamente',
                },
                version: 1,
              },
            ],
            version: 2,
          },
          {
            id: 'plan-borrador-1',
            asignacionId: 'asig-mat-1',
            unidad: 2,
            titulo: 'Inecuaciones básicas',
            estado: 'BORRADOR',
            datosInformativos: {
              cursoNombre: '8vo EGB A',
              materiaNombre: 'Matemática',
              fechaInicio: '2026-12-14',
              fechaFin: '2026-12-18',
              objetivoAprendizaje: 'Comparar expresiones algebraicas.',
              ejesTransversales: 'Razonamiento',
              estandarAprendizaje: 'E.M.4.2',
              adaptacionesDua: '',
            },
            version: 1,
          },
        ]),
      });
    });

    await entrar(page);
    await page.getByTestId('nav-item-planificaciones-erca').click();
    await page.getByTestId('tab-calendario-planificacion').click();

    const calendario = page.getByTestId('calendario-planificacion-docente');
    await expect(calendario).toContainText('Semana 1 — Ecuaciones lineales');
    await expect(calendario).not.toContainText('Inecuaciones básicas');

    await page.getByTestId('btn-vista-mensual').click();
    await expect(page.getByTestId('titulo-mes-calendario')).toContainText(
      'Diciembre 2026',
    );
    await page
      .getByTestId('dia-calendario-2026-12-02')
      .getByText('Semana 1 — Ecuaciones lineales')
      .click();
    await expect(page.getByTestId('detalle-evento-calendario')).toContainText(
      'Despeje de variables',
    );
  });

  test('el estudiante visualiza su calendario en agenda, filtra por tipo y cambia a vista mensual', async ({
    page,
  }) => {
    await simularSesion(page, ['ESTUDIANTE']);

    await page.route('**/api/*/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'UP' }),
      });
    });

    await page.route('**/api/academico/reportes/mi-tablero**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          estudianteId: 'est-1',
          promedioGeneral: 8.6,
          porcentajeAsistencia: 97,
          alertasPromedioBajo: [],
          calificaciones: [],
          horario: [],
          actividadesProximas: [
            {
              id: 'act-1',
              titulo: 'Taller de fracciones',
              tipo: 'TAREA',
              materia: 'Matemática',
              fechaEntrega: '2026-12-09',
            },
            {
              id: 'act-2',
              titulo: 'Prueba de literatura',
              tipo: 'PRUEBA',
              materia: 'Lengua y Literatura',
              fechaEntrega: '2026-12-16',
            },
          ],
        }),
      });
    });

    await entrar(page);
    await page.getByTestId('nav-item-seguimiento-estudiantil').click();

    const calendario = page.getByTestId('calendario-actividades-estudiante');
    await expect(calendario).toContainText('Taller de fracciones');
    await expect(calendario).toContainText('Prueba de literatura');

    await page.getByTestId('filtro-tipo-calendario').selectOption('PRUEBA');
    await expect(calendario).not.toContainText('Taller de fracciones');
    await expect(calendario).toContainText('Prueba de literatura');

    await page.getByTestId('filtro-tipo-calendario').selectOption('TODOS');
    await page.getByTestId('btn-vista-mensual').click();
    await expect(page.getByTestId('dia-calendario-2026-12-09')).toContainText(
      'Taller de fracciones',
    );
  });
});
