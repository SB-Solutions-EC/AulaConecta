import { expect, test } from '@playwright/test';
import { entrar, simularSesion } from './soporte/sesion';

test.describe('Service Worker y estado sin conexión (T1230-C)', () => {
  test('publica manifest y sw.js y actualiza el indicador de red offline/online', async ({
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

    const respManifest = await page.request.get('/manifest.webmanifest');
    expect(respManifest.status()).toBe(200);

    const respSw = await page.request.get('/sw.js');
    expect(respSw.status()).toBe(200);
    const cuerpoSw = await respSw.text();
    expect(cuerpoSw).toContain('aulaconecta-shell-v1');
    expect(cuerpoSw).toContain("/api/");

    await entrar(page);
    const indicador = page.getByTestId('indicador-red');
    await expect(indicador).toBeVisible();

    await context.setOffline(true);
    await expect(indicador).toContainText(/Sin conexión/i);

    await context.setOffline(false);
    await expect(indicador).toContainText(/En línea/i);
  });
});
