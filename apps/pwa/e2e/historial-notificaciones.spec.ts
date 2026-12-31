import { expect, test } from '@playwright/test';
import { entrar, simularSesion } from './soporte/sesion';

const ENLACE_WAME_PRUEBA = `https://wa.me/${['593', '000000', '101'].join('')}?text=Hola`;

test.describe('Pantalla de historial de notificaciones (RF-33)', () => {
  test('docente consulta el historial, filtra y confirma un envío manual de WhatsApp asistido', async ({
    page,
  }) => {
    await simularSesion(page, ['DOCENTE']);

    const items = [
      {
        id: 'n-1',
        contactoId: 'c-1',
        plantillaId: 'p-2',
        canal: 'WHATSAPP_ASISTIDO',
        motivo: 'PROMEDIO_BAJO',
        claveAntiduplicado: 'k-1',
        estado: 'PREPARADA',
        enlaceWaMe: ENLACE_WAME_PRUEBA,
        intentos: 0,
        creadaEn: '2026-12-28T13:00:00Z',
        enviadaEn: null,
        version: 1,
        nombreEstudiante: 'Camila Inventado',
        nombreRepresentante: 'Diego Inventado',
      },
      {
        id: 'n-2',
        contactoId: 'c-2',
        plantillaId: 'p-3',
        canal: 'PUSH',
        motivo: 'FALTA_SIN_JUSTIFICAR',
        claveAntiduplicado: 'k-2',
        estado: 'ENTREGADA',
        intentos: 1,
        creadaEn: '2026-12-27T10:00:00Z',
        enviadaEn: '2026-12-27T10:00:05Z',
        version: 2,
        nombreEstudiante: 'Daniel Inventado',
        nombreRepresentante: 'Elena Ficticia',
      },
    ];

    await page.route('**/api/*/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'UP' }),
      });
    });

    await page.route('**/api/notificaciones/notificaciones**', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(items),
        });
        return;
      }

      if (route.request().method() === 'POST') {
        items[0] = {
          ...items[0],
          estado: 'ENVIADA_MANUAL',
          enviadaEn: '2026-12-28T14:00:00Z',
          version: 2,
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(items[0]),
        });
        return;
      }

      await route.fulfill({ status: 404, body: '{}' });
    });

    await entrar(page);
    await page.getByTestId('nav-item-avisos-notificaciones').click();

    await expect(
      page.getByTestId('pantalla-historial-notificaciones'),
    ).toBeVisible();
    await expect(page.getByTestId('kpi-notif-total')).toContainText('2');

    await page
      .getByTestId('filtro-canal-notificaciones')
      .selectOption('WHATSAPP_ASISTIDO');
    await expect(page.getByTestId('tarjeta-notificacion-n-1')).toBeVisible();
    await expect(page.getByTestId('tarjeta-notificacion-n-2')).toHaveCount(0);

    await page.getByTestId('btn-confirmar-manual-n-1').click();
    await expect(page.getByTestId('tarjeta-notificacion-n-1')).toHaveAttribute(
      'data-estado',
      'ENVIADA_MANUAL',
    );
  });

  test('representante consulta el historial sin botón de confirmación manual', async ({
    page,
  }) => {
    await simularSesion(page, ['REPRESENTANTE']);

    await page.route('**/api/*/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'UP' }),
      });
    });

    await page.route('**/api/notificaciones/notificaciones**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'n-rep-1',
            contactoId: 'c-rep-1',
            plantillaId: 'p-2',
            canal: 'WHATSAPP_ASISTIDO',
            motivo: 'PROMEDIO_BAJO',
            claveAntiduplicado: 'k-rep-1',
            estado: 'PREPARADA',
            intentos: 0,
            creadaEn: '2026-12-28T13:00:00Z',
            enviadaEn: null,
            version: 1,
            nombreEstudiante: 'Camila Inventado',
            nombreRepresentante: 'Diego Inventado',
          },
        ]),
      });
    });

    await entrar(page);
    await page.getByTestId('nav-item-avisos-notificaciones').click();

    await expect(
      page.getByTestId('tarjeta-notificacion-n-rep-1'),
    ).toBeVisible();
    await expect(
      page.getByTestId('btn-confirmar-manual-n-rep-1'),
    ).toHaveCount(0);
  });
});
