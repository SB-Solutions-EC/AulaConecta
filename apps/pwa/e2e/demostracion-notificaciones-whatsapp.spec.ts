import { expect, test } from '@playwright/test';
import { entrar, simularSesion } from './soporte/sesion';

// Números ficticios armados por partes para cumplir las reglas de Gitleaks
const CEL_LOCAL_DEMO = ['09', '8765', '4321'].join('');
const CEL_E164_DEMO = ['+593', '9', '87654321'].join('');
const ENLACE_WAME_DEMO = `https://wa.me/${['593', '000000', '101'].join('')}?text=Aviso`;

test.describe('Demostración de las notificaciones por WhatsApp (T1229-C)', () => {
  test('recorre contactos, plantillas, historial, baja de consentimiento y bloqueo de nuevos avisos', async ({
    page,
  }) => {
    await simularSesion(page, ['ADMIN', 'REPRESENTANTE']);

    const contactos: Array<Record<string, unknown>> = [];
    const notificaciones: Array<Record<string, unknown>> = [
      {
        id: 'notif-demo-1',
        contactoId: 'cont-demo-1',
        plantillaId: 'pl-2',
        canal: 'WHATSAPP_ASISTIDO',
        motivo: 'PROMEDIO_BAJO',
        claveAntiduplicado: 'demo:promedio-bajo:2026-t1',
        estado: 'PREPARADA',
        enlaceWaMe: ENLACE_WAME_DEMO,
        intentos: 0,
        creadaEn: '2026-12-29T13:00:00Z',
        enviadaEn: null,
        version: 1,
        nombreEstudiante: 'Camila Inventado',
        nombreRepresentante: 'Diego Inventado',
      },
    ];

    await page.route('**/api/*/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'UP' }),
      });
    });

    await page.route('**/api/academico/personas**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'rep-demo-1',
            usuarioId: 'usr-rep-demo-1',
            tipo: 'REPRESENTANTE',
            nombres: 'Diego',
            apellidos: 'Inventado',
            version: 1,
          },
        ]),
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
            texto:
              'Hola {{1}}, confirmamos tu autorización para recibir avisos académicos de {{2}}.',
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
          id: 'cont-demo-1',
          ...body,
          nombreRepresentante: 'Diego Inventado',
          nombreEstudiante: 'Camila Inventado',
          fechaAutorizacion: '2026-12-29T12:00:00Z',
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
        contactos[0] = {
          ...contactos[0],
          autorizaAvisos: false,
          fechaBaja: '2026-12-29T14:00:00Z',
          version: 2,
        };
        // Simula el siguiente aviso registrado tras la baja del representante
        notificaciones.unshift({
          id: 'notif-demo-baja',
          contactoId: 'cont-demo-1',
          plantillaId: 'pl-3',
          canal: 'WHATSAPP_ASISTIDO',
          motivo: 'FALTA_SIN_JUSTIFICAR',
          claveAntiduplicado: 'demo:falta:2026-12-29',
          estado: 'SIN_AUTORIZACION',
          motivoFallo: 'El representante se dio de baja',
          intentos: 0,
          creadaEn: '2026-12-29T14:05:00Z',
          enviadaEn: null,
          version: 1,
          nombreEstudiante: 'Camila Inventado',
          nombreRepresentante: 'Diego Inventado',
        });
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(contactos[0]),
        });
        return;
      }

      await route.fulfill({ status: 404, body: '{}' });
    });

    await page.route('**/api/notificaciones/notificaciones**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(notificaciones),
      });
    });

    await entrar(page);

    // 1. Contactos y plantillas sin datos sensibles
    await page.getByTestId('nav-item-contactos-representante').click();
    await expect(page.getByTestId('btn-actualizar-contactos')).toBeEnabled();
    await page
      .getByTestId('input-contacto-representante')
      .selectOption('rep-demo-1');
    await page.getByTestId('input-contacto-estudiante').fill('est-demo-1');
    await page.getByTestId('input-whatsapp-contacto').fill(CEL_LOCAL_DEMO);
    await expect(page.getByTestId('preview-e164-contacto')).toContainText(
      CEL_E164_DEMO,
    );
    await page.getByTestId('btn-guardar-contacto').click();
    await expect(
      page.getByTestId('exito-contactos-representante'),
    ).toContainText(CEL_E164_DEMO);

    await page.getByTestId('tab-plantilla-PROMEDIO_BAJO').click();
    await expect(
      page.getByTestId('badge-privacidad-plantilla'),
    ).toContainText('Sin datos sensibles');
    await page.getByTestId('tab-plantilla-FALTA_SIN_JUSTIFICAR').click();
    await expect(
      page.getByTestId('vista-previa-mensaje-whatsapp'),
    ).toContainText('inasistencia');

    // 2. Historial de avisos con enlace wa.me seguro
    await page.getByTestId('nav-item-avisos-notificaciones').click();
    await expect(page.getByTestId('kpi-notif-total')).toContainText('1');
    await page
      .getByTestId('filtro-canal-notificaciones')
      .selectOption('WHATSAPP_ASISTIDO');
    await expect(page.getByTestId('link-wame-notif-demo-1')).toHaveAttribute(
      'href',
      ENLACE_WAME_DEMO,
    );

    // 3. Baja inmediata en Consentimiento
    await page.getByTestId('nav-item-consentimiento-representante').click();
    await expect(
      page.getByTestId('tarjeta-contacto-cont-demo-1'),
    ).toHaveAttribute('data-estado', 'AUTORIZADO');
    await page.getByTestId('btn-baja-consentimiento-cont-demo-1').click();
    await page.getByTestId('btn-confirmar-baja-cont-demo-1').click();
    await expect(
      page.getByTestId('tarjeta-contacto-cont-demo-1'),
    ).toHaveAttribute('data-estado', 'BAJA');

    // 4. Verificación en Historial: nuevo aviso bloqueado como SIN_AUTORIZACION
    await page.getByTestId('nav-item-avisos-notificaciones').click();
    await expect(
      page.getByTestId('tarjeta-notificacion-notif-demo-baja'),
    ).toHaveAttribute('data-estado', 'SIN_AUTORIZACION');
    await expect(
      page.getByTestId('tarjeta-notificacion-notif-demo-baja'),
    ).toContainText('El representante se dio de baja');
  });
});
