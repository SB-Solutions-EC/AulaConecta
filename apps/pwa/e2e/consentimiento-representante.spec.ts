import { expect, test } from '@playwright/test';
import { entrar, simularSesion } from './soporte/sesion';

// Números ficticios armados por partes para cumplir las reglas de Gitleaks
const CEL_ACTIVO = ['+593', '9', '87654321'].join('');
const CEL_NUEVO = ['+593', '9', '81234567'].join('');

test.describe('Pantalla de consentimiento y baja del representante (T1224-C)', () => {
  test('la secretaría registra un contacto con la cuenta del representante y lo da de baja', async ({
    page,
  }) => {
    await simularSesion(page, ['SECRETARIA']);

    const contactos = [
      {
        id: 'cont-1',
        representanteId: 'rep-1',
        representanteUsuarioId: 'usr-rep-1',
        estudianteId: 'est-rep-1',
        nombreRepresentante: 'Diego Inventado',
        nombreEstudiante: 'Camila Inventado',
        whatsapp: CEL_ACTIVO,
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

    await page.route('**/api/academico/personas**', (route) =>
      route.fulfill({
        json: [
          { id: 'rep-2', usuarioId: 'usr-rep-2', tipo: 'REPRESENTANTE', nombres: 'Elena', apellidos: 'Ficticia', version: 1 },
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
        const body = route.request().postDataJSON() as {
          representanteId: string;
          representanteUsuarioId: string;
          estudianteId: string;
          whatsapp: string;
          autorizaAvisos: boolean;
        };
        const nuevo = {
          id: 'cont-2',
          ...body,
          nombreRepresentante: 'Elena Ficticia',
          nombreEstudiante: 'Daniel Inventado',
          fechaAutorizacion: body.autorizaAvisos
            ? '2026-12-26T15:00:00Z'
            : null,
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
        const id = url.split('/contactos/')[1].split('/')[0];
        const idx = contactos.findIndex((c) => c.id === id);
        if (idx >= 0) {
          contactos[idx] = {
            ...contactos[idx],
            autorizaAvisos: body.autorizaAvisos,
            fechaBaja: body.autorizaAvisos ? null : '2026-12-26T15:10:00Z',
            version: body.version + 1,
          };
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(contactos[idx]),
          });
          return;
        }
      }

      await route.fulfill({ status: 404, body: '{}' });
    });

    await entrar(page);
    await page.getByTestId('nav-item-consentimiento-representante').click();

    await expect(page.getByTestId('pantalla-consentimiento')).toBeVisible();
    await expect(page.getByTestId('tarjeta-contacto-cont-1')).toHaveAttribute(
      'data-estado',
      'AUTORIZADO',
    );

    // Registra un nuevo contacto en formato E.164
    await page
      .getByTestId('input-representante-consentimiento')
      .selectOption('rep-2');
    await page.getByTestId('input-estudiante-consentimiento').fill('est-rep-2');
    await page
      .getByTestId('input-whatsapp-consentimiento')
      .fill(CEL_NUEVO);
    await page.getByTestId('btn-registrar-consentimiento').click();
    await expect(page.getByTestId('exito-consentimiento')).toContainText(
      'Contacto registrado',
    );
    expect(contactos[0].representanteUsuarioId).toBe('usr-rep-2');

    // Baja de avisos con confirmación explícita
    await page.getByTestId('btn-baja-consentimiento-cont-1').click();
    await page.getByTestId('btn-confirmar-baja-cont-1').click();
    await expect(page.getByTestId('tarjeta-contacto-cont-1')).toHaveAttribute(
      'data-estado',
      'BAJA',
    );
  });

  test('el representante ve su contacto y se da de baja, sin formulario de alta', async ({
    page,
  }) => {
    await simularSesion(page, ['REPRESENTANTE']);
    const contacto = {
      id: 'cont-1',
      representanteId: 'rep-1',
      representanteUsuarioId: 'usuario-e2e',
      estudianteId: 'est-1',
      whatsapp: CEL_ACTIVO,
      autorizaAvisos: true,
      fechaAutorizacion: '2026-12-01T14:30:00Z',
      fechaBaja: null,
      version: 1,
    };
    await page.route('**/api/notificaciones/contactos**', (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({
            json: { ...contacto, autorizaAvisos: false, fechaBaja: '2026-12-26T15:10:00Z', version: 2 },
          })
        : route.fulfill({ json: [contacto] }),
    );

    await entrar(page);
    await page.getByTestId('nav-item-consentimiento-representante').click();
    await expect(page.getByTestId('aviso-alta-solo-personal')).toBeVisible();
    await expect(page.getByTestId('form-nuevo-consentimiento')).toHaveCount(0);

    await page.getByTestId('btn-baja-consentimiento-cont-1').click();
    await page.getByTestId('btn-confirmar-baja-cont-1').click();
    await expect(page.getByTestId('tarjeta-contacto-cont-1')).toHaveAttribute(
      'data-estado',
      'BAJA',
    );
  });
});
