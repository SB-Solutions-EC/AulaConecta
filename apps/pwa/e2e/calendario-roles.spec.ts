import { expect, test } from '@playwright/test';

test.describe('Acceso al calendario por rol (RF-16) @sprint7', () => {
  test('estudiante y representante consultan su calendario; otros roles quedan bloqueados', async ({
    page,
  }) => {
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

    await page.goto('/');
    await page.getByRole('button', { name: 'Estudiante' }).click();
    await page.getByTestId('nav-item-seguimiento-estudiantil').click();

    const calendario = page.getByTestId('calendario-actividades-estudiante');
    await expect(calendario).toContainText('Actividad del estudiante');
    await expect(calendario).not.toContainText('Actividad del representado');

    const consultasAntesDeRolesNoAutorizados = consultas.length;
    for (const rol of [
      'Administrador (Vicerrector)',
      'Secretaría',
      'Docente',
    ]) {
      await page.getByRole('button', { name: rol, exact: true }).click();
      await expect(page.getByTestId('vista-acceso-denegado')).toContainText(
        'Sin permisos para Tablero y horario',
      );
      await expect(calendario).toHaveCount(0);
    }
    expect(consultas).toHaveLength(consultasAntesDeRolesNoAutorizados);

    await page.getByRole('button', { name: 'Representante' }).click();
    await expect(calendario).toContainText('Actividad del representado');
    await expect(calendario).not.toContainText('Actividad del estudiante');
    expect(consultas).toContain('est-rep-1');
  });
});
