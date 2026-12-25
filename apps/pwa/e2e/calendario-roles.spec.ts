import { expect, test } from '@playwright/test';
import { entrar, simularSesion } from './soporte/sesion';

test.describe('Acceso al calendario por rol (RF-16) @sprint7', () => {
  test('estudiante y representante consultan su calendario; otros roles quedan bloqueados', async ({
    page,
  }) => {
    // Va primero: las rutas simuladas más abajo tienen prioridad sobre su respuesta por defecto
    await simularSesion(page, ['ADMIN', 'SECRETARIA', 'DOCENTE', 'ESTUDIANTE', 'REPRESENTANTE']);

    const consultas: string[] = [];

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
      consultas.push(estudianteId ?? 'autenticado');

      const esRepresentado = estudianteId === 'est-rep-1';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          estudianteId: estudianteId ?? 'est-auth-1',
          promedioGeneral: 8.5,
          porcentajeAsistencia: 96,
          alertasPromedioBajo: [],
          calificaciones: [],
          horario: [],
          actividadesProximas: [
            {
              id: esRepresentado ? 'act-rep-1' : 'act-est-1',
              titulo: esRepresentado
                ? 'Actividad del representado'
                : 'Actividad del estudiante',
              tipo: 'TAREA',
              materia: 'Ciencias Naturales',
              fechaEntrega: '2026-12-18',
            },
          ],
        }),
      });
    });

    await entrar(page);
    const selectorRol = page.getByTestId('selector-rol');
    const moduloTablero = page.getByTestId('nav-item-seguimiento-estudiantil');
    await selectorRol.selectOption('ESTUDIANTE');
    await moduloTablero.click();

    const calendario = page.getByTestId('calendario-actividades-estudiante');
    await expect(calendario).toContainText('Actividad del estudiante');
    await expect(calendario).not.toContainText('Actividad del representado');

    const consultasAntesDeRolesNoAutorizados = consultas.length;
    // Al cambiar de rol la app vuelve al inicio; la guarda de la ruta se prueba en rutasProtegidas.test.tsx
    for (const rol of ['ADMIN', 'SECRETARIA', 'DOCENTE']) {
      await selectorRol.selectOption(rol);
      await expect(selectorRol).toHaveValue(rol);
      await expect(moduloTablero).toHaveCount(0);
      await expect(page.getByTestId('nav-item-horario-estudiante')).toHaveCount(0);
      await expect(calendario).toHaveCount(0);
    }
    expect(consultas).toHaveLength(consultasAntesDeRolesNoAutorizados);

    await selectorRol.selectOption('REPRESENTANTE');
    await moduloTablero.click();
    await expect(calendario).toContainText('Actividad del representado');
    await expect(calendario).not.toContainText('Actividad del estudiante');
    expect(consultas).toContain('est-rep-1');
  });
});
