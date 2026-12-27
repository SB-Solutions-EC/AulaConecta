import { expect, test } from '@playwright/test';
import { entrar, simularSesion } from './soporte/sesion';

// Números ficticios armados por partes para cumplir las reglas de Gitleaks
const CEL_LOCAL = ['09', '8765', '4321'].join('');
const CEL_E164 = ['+593', '9', '87654321'].join('');

test.describe('Pantalla de contactos del representante y plantillas (T1222-C)', () => {
  test('normaliza número local ecuatoriano, guarda el contacto y muestra las 3 plantillas', async ({
    page,
  }) => {
    await simularSesion(page, ['SECRETARIA']);

    const contactos: Array<Record<string, unknown>> = [
      {
        id: 'cont-1',
        representanteId: 'rep-1',
        representanteUsuarioId: 'usr-rep-1',
        estudianteId: 'est-1',
        nombreRepresentante: 'Diego Inventado',
        nombreEstudiante: 'Camila Inventado',
        whatsapp: CEL_E164,
        autorizaAvisos: true,
        fechaAutorizacion: '2026-12-01T14:30:00Z',
        fechaBaja: null,
        version: 1,
      },
    ];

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
            texto: 'Hola {{1}}, confirmamos avisos de {{2}}.',
            activa: true,
            version: 1,
          },
          {
            id: 'pl-2',
            codigo: 'PROMEDIO_BAJO',
            nombreMeta: 'alerta_promedio_bajo',
            texto: 'Hola {{1}}, novedad académica de {{2}} en {{3}}.',
            activa: true,
            version: 1,
          },
          {
            id: 'pl-3',
            codigo: 'FALTA_SIN_JUSTIFICAR',
            nombreMeta: 'alerta_falta_sin_justificar',
            texto: 'Hola {{1}}, inasistencia de {{2}} el {{3}} en {{4}}.',
            activa: true,
            version: 1,
          },
        ]),
      });
    });

    await page.route('**/api/academico/personas**', (route) =>
      route.fulfill({
        json: [
          { id: 'rep-2', usuarioId: 'usr-rep-2', tipo: 'REPRESENTANTE', nombres: 'Elena', apellidos: 'Ficticia', version: 1 },
        ],
      }),
    );

    await page.route('**/api/notificaciones/contactos**', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(contactos),
        });
        return;
      }

      const body = route.request().postDataJSON() as Record<string, unknown>;
      const nuevo = {
        id: 'cont-2',
        ...body,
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
    });

    await entrar(page);
    await page.getByTestId('nav-item-contactos-representante').click();

    await expect(
      page.getByTestId('pantalla-contactos-representante'),
    ).toBeVisible();

    await page.getByTestId('input-contacto-representante').selectOption('rep-2');
    await page.getByTestId('input-contacto-estudiante').fill('est-2');
    await page.getByTestId('input-whatsapp-contacto').fill(CEL_LOCAL);
    await expect(page.getByTestId('preview-e164-contacto')).toContainText(
      CEL_E164,
    );
    await page.getByTestId('btn-guardar-contacto').click();
    await expect(
      page.getByTestId('exito-contactos-representante'),
    ).toContainText(CEL_E164);
    expect(contactos[0]).toMatchObject({
      representanteId: 'rep-2',
      representanteUsuarioId: 'usr-rep-2',
    });

    await page.getByTestId('tab-plantilla-PROMEDIO_BAJO').click();
    await expect(
      page.getByTestId('vista-previa-mensaje-whatsapp'),
    ).toContainText('Matemática');

    await page.getByTestId('tab-plantilla-FALTA_SIN_JUSTIFICAR').click();
    await expect(
      page.getByTestId('vista-previa-mensaje-whatsapp'),
    ).toContainText('inasistencia');
  });
});
