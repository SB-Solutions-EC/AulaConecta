import { describe, expect, it, vi } from 'vitest';
import type { ClienteHttp } from './clienteHttp';
import {
  ServicioContactosRepresentanteApi,
  detectarDatosSensiblesEnPlantilla,
  normalizarWhatsapp,
  previsualizarPlantilla,
} from './contactosRepresentanteApi';

// Números ficticios armados por partes para cumplir las reglas de Gitleaks
const CEL_ECUADOR = ['+593', '9', '87654321'].join('');
const CEDULA_SINTETICA = ['99', '1234', '5678'].join('');

describe('contactosRepresentanteApi', () => {
  it('normaliza celular ecuatoriano local, prefijo 00 y rechaza fijos o formatos inválidos', () => {
    expect(normalizarWhatsapp('0987 654-321')).toEqual({
      valido: true,
      normalizado: CEL_ECUADOR,
      error: null,
    });
    expect(normalizarWhatsapp('00593 (98) 765.4321')).toEqual({
      valido: true,
      normalizado: CEL_ECUADOR,
      error: null,
    });
    expect(normalizarWhatsapp('+34600112233')).toEqual({
      valido: true,
      normalizado: '+34600112233',
      error: null,
    });

    const fijo = normalizarWhatsapp('+59322345678');
    expect(fijo.valido).toBe(false);
    expect(fijo.error).toMatch(/celular/i);
    expect(fijo.error).not.toContain('22345678');

    expect(normalizarWhatsapp('')).toMatchObject({ valido: false });
    expect(normalizarWhatsapp('12345')).toMatchObject({ valido: false });
  });

  it('previsualiza plantillas como texto plano y detecta datos sensibles', () => {
    const plantilla =
      'Hola {{1}}, registramos una novedad académica de {{2}} en {{3}}.';
    expect(
      previsualizarPlantilla(plantilla, {
        1: 'Diego',
        2: 'Camila',
        3: 'Matemática',
      }),
    ).toBe('Hola Diego, registramos una novedad académica de Camila en Matemática.');
    expect(detectarDatosSensiblesEnPlantilla(plantilla)).toEqual([]);

    const insegura = `Hola {{1}}, nota 6.50, cédula ${CEDULA_SINTETICA}, correo a@b.com https://x.ec?a=1`;
    expect(detectarDatosSensiblesEnPlantilla(insegura)).toHaveLength(4);
  });

  it('invoca las rutas de contactos y plantillas en ms-notificaciones', async () => {
    const get = vi.fn().mockResolvedValue([]);
    const post = vi.fn().mockResolvedValue({ id: 'c-1' });
    const api = new ServicioContactosRepresentanteApi({
      get,
      post,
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
      whatsapp: CEL_ECUADOR,
      autorizaAvisos: true,
    };
    await api.crearContacto(solicitud);
    expect(post).toHaveBeenCalledWith(
      '/api/notificaciones/contactos',
      solicitud,
    );

    await api.listarPlantillas();
    expect(get).toHaveBeenLastCalledWith('/api/notificaciones/plantillas');
  });
});
