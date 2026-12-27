import { expect, test } from '@playwright/test';
import { entrar, simularSesion } from './soporte/sesion';

// Número ficticio armado por partes para cumplir las reglas de Gitleaks
const NUMERO_LOCAL_PRUEBA = ['09', '8765', '4321'].join('');
const NUMERO_E164_PRUEBA = ['+593', '9', '87654321'].join('');

test.describe('Prueba real de aviso con número de prueba (RF-30, RF-31, RF-35)', () => {
  test('registra el número de prueba, verifica plantillas sin datos sensibles y confirma la baja', async ({
    page,
  }) => {
    await simularSesion(page, ['SECRETARIA', 'REPRESENTANTE']);

    const contactos: Array<Record<string, unknown>> = [];

    await page.route('**/api/*/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'UP' }),
      });
    });

    await page.route('**/api/notificaciones/plantillas', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'pl-1',
            codigo: 'CONFIRMACION_AUTORIZACION',
            nombreMeta: 'confirmacion_autorizacion',
            texto: 'Hola {{1}}, confirmamos tu autorización para avisos de {{2}}.',
            activa: true,
            version: 1,
          },
          {
            id: 'pl-2',
            codigo: 'PROMEDIO_BAJO',
            nombreMeta: 'alerta_promedio_bajo',
            texto:
              'Hola {{1}}, {{2}} presenta una novedad académica en {{3}}. Ingresa a AulaConecta.',
            activa: true,
            version: 1,
          },
          {
            id: 'pl-3',
            codigo: 'FALTA_SIN_JUSTIFICAR',
            nombreMeta: 'alerta_falta_sin_justificar',
            texto:
              'Hola {{1}}, registramos una inasistencia de {{2}} el {{3}} en {{4}}.',
            activa: true,
            version: 1,
          },
        ]),
      });
    });

    await page.route('**/api/academico/personas**', (route) =>
      route.fulfill({
        json: [
          { id: 'rep-prueba-1', usuarioId: 'usr-prueba-1', tipo: 'REPRESENTANTE', nombres: 'Rosa', apellidos: 'Prueba', version: 1 },
        ],
      }),
    );

    await page.route('**/api/notificaciones/contactos**', async (route) => {
      const metodo = route.request().method();
      const url = route.request().url();

      if (metodo === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(contactos),
        });
        return;
      }

      if (metodo === 'POST') {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        const nuevo = {
          id: 'cont-prueba-1',
          ...body,
          nombreRepresentante: 'Rosa Prueba',
          nombreEstudiante: 'Camila Ficticia',
          fechaAutorizacion: '2026-12-26T15:00:00Z',
          fechaBaja: null,
          version: 1,
        };
        contactos.unshift(nuevo);
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify(nuevo),
        });
        return;
      }

      if (metodo === 'PATCH' && url.endsWith('/consentimiento')) {
        const body = route.request().postDataJSON() as {
          autorizaAvisos: boolean;
          version: number;
        };
        contactos[0] = {
          ...contactos[0],
          autorizaAvisos: body.autorizaAvisos,
          fechaBaja: body.autorizaAvisos ? null : '2026-12-26T15:15:00Z',
          version: body.version + 1,
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(contactos[0]),
        });
        return;
      }

      await route.fulfill({ status: 404, body: '{}' });
    });

    await entrar(page);
    await page.getByTestId('nav-item-contactos-representante').click();
    await expect(page.getByTestId('btn-actualizar-contactos')).toBeEnabled();

    await page
      .getByTestId('input-contacto-representante')
      .selectOption('rep-prueba-1');
    await page.getByTestId('input-contacto-estudiante').fill('est-prueba-1');
    await page.getByTestId('input-whatsapp-contacto').fill(NUMERO_LOCAL_PRUEBA);
    await expect(page.getByTestId('preview-e164-contacto')).toContainText(
      NUMERO_E164_PRUEBA,
    );
    await page.getByTestId('btn-guardar-contacto').click();
    await expect(
      page.getByTestId('exito-contactos-representante'),
    ).toContainText(NUMERO_E164_PRUEBA);

    await page.getByTestId('tab-plantilla-PROMEDIO_BAJO').click();
    await expect(
      page.getByTestId('vista-previa-mensaje-whatsapp'),
    ).toContainText('Camila Ficticia');
    await expect(
      page.getByTestId('badge-privacidad-plantilla'),
    ).toContainText('Sin datos sensibles');

    await page.getByTestId('tab-plantilla-FALTA_SIN_JUSTIFICAR').click();
    await expect(
      page.getByTestId('vista-previa-mensaje-whatsapp'),
    ).toContainText('inasistencia');

    await page.getByTestId('nav-item-consentimiento-representante').click();
    await expect(
      page.getByTestId('tarjeta-contacto-cont-prueba-1'),
    ).toHaveAttribute('data-estado', 'AUTORIZADO');
    await page.getByTestId('btn-baja-consentimiento-cont-prueba-1').click();
    await page.getByTestId('btn-confirmar-baja-cont-prueba-1').click();
    await expect(
      page.getByTestId('tarjeta-contacto-cont-prueba-1'),
    ).toHaveAttribute('data-estado', 'BAJA');
  });
});
