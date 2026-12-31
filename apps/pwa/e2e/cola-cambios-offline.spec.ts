import { expect, test } from '@playwright/test';
import { entrar, simularSesion } from './soporte/sesion';

test.describe('Cola local de cambios e indicador de conexión (T1231-C)', () => {
  test('el indicador reacciona al cambio offline y online dentro de la sesión', async ({
    page,
    context,
  }) => {
    await simularSesion(page, ['DOCENTE']);

    await page.route('**/api/*/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'UP' }),
      });
    });

    await entrar(page);
    const indicador = page.getByTestId('indicador-red');
    await expect(indicador).toContainText(/En línea/i);

    await context.setOffline(true);
    await expect(indicador).toContainText(/Sin conexión/i);

    await context.setOffline(false);
    await expect(indicador).toContainText(/En línea/i);
  });
});
