import type { Page } from '@playwright/test';

/**
 * Simula ms-identidad para entrar a la PWA con los roles indicados. Cualquier otra llamada a /api responde 404,
 * para que la prueba no dependa de si hay un gateway levantado. Debe llamarse antes de registrar las rutas
 * propias de la prueba: en Playwright gana la última ruta registrada.
 */
export async function simularSesion(page: Page, roles: readonly string[]): Promise<void> {
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => route.fulfill({ status: 404, json: { codigo: 'NO_SIMULADO', mensaje: 'Ruta no simulada' } }),
  );
  await page.route('**/api/identidad/auth/login', (route) =>
    route.fulfill({
      json: {
        accessToken: 'token-de-prueba',
        tokenType: 'Bearer',
        expiresIn: 900,
        usuario: { id: 'usuario-e2e', nombreUsuario: 'usuario.prueba', roles, debeCambiarClave: false },
      },
    }),
  );
}

export async function entrar(page: Page): Promise<void> {
  await page.goto('/');
  await page.locator('#campo-nombre-usuario').fill('usuario.prueba');
  await page.locator('#campo-clave-acceso').fill('clave-solo-de-prueba');
  await page.getByTestId('boton-enviar-login').click();
}
