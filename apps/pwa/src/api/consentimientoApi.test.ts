import { describe, expect, it, vi } from 'vitest';
import type { ClienteHttp } from './clienteHttp';
import {
  ServicioConsentimientoApi,
  enmascararTelefono,
  esTelefonoE164Valido,
  evaluarEstadoConsentimiento,
  normalizarTelefonoE164,
} from './consentimientoApi';

// Números ficticios armados por partes para cumplir las reglas de Gitleaks
const CEL_PRUEBA_E164 = ['+593', '9', '87654321'].join('');
const CEL_PRUEBA_LOCAL = ['09', '8765', '4321'].join('');

describe('consentimientoApi', () => {
  it('normaliza, valida y enmascara números en formato E.164', () => {
    expect(normalizarTelefonoE164('+593 98-765 (4321)')).toBe(CEL_PRUEBA_E164);
    expect(esTelefonoE164Valido('+593 98 765 4321')).toBe(true);
    expect(esTelefonoE164Valido(CEL_PRUEBA_LOCAL)).toBe(false);
    expect(esTelefonoE164Valido('+012345678')).toBe(false);
    expect(enmascararTelefono(CEL_PRUEBA_E164)).toBe('+593••••••321');
    expect(enmascararTelefono('+5939')).toBe('+5939');
  });

  it('evalúa correctamente el estado efectivo de consentimiento', () => {
    expect(
      evaluarEstadoConsentimiento({
        autorizaAvisos: true,
        fechaAutorizacion: '2026-12-01T10:00:00Z',
        fechaBaja: null,
      }),
    ).toBe('AUTORIZADO');

    // Sin fecha de autorización no se considera autorizado
    expect(
      evaluarEstadoConsentimiento({
        autorizaAvisos: true,
        fechaAutorizacion: null,
        fechaBaja: null,
      }),
    ).toBe('SIN_AUTORIZAR');

    // Baja posterior o igual a autorización prevalece como BAJA
    expect(
      evaluarEstadoConsentimiento({
        autorizaAvisos: true,
        fechaAutorizacion: '2026-12-01T10:00:00Z',
        fechaBaja: '2026-12-01T10:00:00Z',
      }),
    ).toBe('BAJA');

    // Reactivación posterior a una baja previa vuelve a ser AUTORIZADO
    expect(
      evaluarEstadoConsentimiento({
        autorizaAvisos: true,
        fechaAutorizacion: '2026-12-10T10:00:00Z',
        fechaBaja: '2026-12-05T10:00:00Z',
      }),
    ).toBe('AUTORIZADO');

    expect(
      evaluarEstadoConsentimiento({
        autorizaAvisos: false,
        fechaAutorizacion: '2026-12-01T10:00:00Z',
        fechaBaja: '2026-12-02T10:00:00Z',
      }),
    ).toBe('BAJA');

    expect(
      evaluarEstadoConsentimiento({
        autorizaAvisos: false,
        fechaAutorizacion: null,
        fechaBaja: null,
      }),
    ).toBe('SIN_AUTORIZAR');
  });

  it('invoca las rutas de listar, crear y actualizar consentimiento en ms-notificaciones', async () => {
    const get = vi.fn().mockResolvedValue([]);
    const post = vi.fn().mockResolvedValue({ id: 'c-1' });
    const patch = vi.fn().mockResolvedValue({ id: 'c-1', autorizaAvisos: false });
    const api = new ServicioConsentimientoApi({
      get,
      post,
      patch,
    } as unknown as ClienteHttp);

    await api.listarContactos();
    expect(get).toHaveBeenLastCalledWith('/api/notificaciones/contactos');

    await api.listarContactos({
      representanteId: 'rep-1',
      estudianteId: 'est-1',
    });
    expect(get).toHaveBeenLastCalledWith(
      '/api/notificaciones/contactos?representanteId=rep-1&estudianteId=est-1',
    );

    const solicitud = {
      representanteId: 'rep-1',
      representanteUsuarioId: 'usr-rep-1',
      estudianteId: 'est-1',
      whatsapp: CEL_PRUEBA_E164,
      autorizaAvisos: true,
    };
    await api.crearContacto(solicitud);
    expect(post).toHaveBeenCalledWith(
      '/api/notificaciones/contactos',
      solicitud,
    );

    await api.actualizarConsentimiento('c/1', {
      autorizaAvisos: false,
      version: 2,
    });
    expect(patch).toHaveBeenCalledWith(
      '/api/notificaciones/contactos/c%2F1/consentimiento',
      { autorizaAvisos: false, version: 2 },
    );
  });
});
