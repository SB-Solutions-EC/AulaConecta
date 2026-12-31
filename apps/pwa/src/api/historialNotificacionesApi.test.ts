import { describe, expect, it, vi } from 'vitest';
import type { ClienteHttp } from './clienteHttp';
import {
  ServicioHistorialNotificacionesApi,
  esEnlaceWaMeSeguro,
  resumirHistorialNotificaciones,
  type NotificacionHistorial,
} from './historialNotificacionesApi';

const BASE: NotificacionHistorial = {
  id: 'n-1',
  contactoId: 'c-1',
  plantillaId: 'p-1',
  canal: 'WHATSAPP_ASISTIDO',
  motivo: 'PROMEDIO_BAJO',
  claveAntiduplicado: 'c-1:whatsapp-asistido:e-1:matematica:promedio-bajo:2026-t1',
  estado: 'PREPARADA',
  intentos: 0,
  creadaEn: '2026-12-28T10:00:00Z',
  version: 1,
};

describe('historialNotificacionesApi', () => {
  it('valida únicamente enlaces https://wa.me seguros', () => {
    const enlaceSeguro = `https://wa.me/${['593', '000000', '101'].join('')}?text=Hola`;
    expect(esEnlaceWaMeSeguro(enlaceSeguro)).toBe(true);
    expect(esEnlaceWaMeSeguro('javascript:alert(1)')).toBe(false);
    expect(esEnlaceWaMeSeguro('http://wa.me/12345678')).toBe(false);
    expect(esEnlaceWaMeSeguro('https://evil.example/12345678')).toBe(false);
    expect(esEnlaceWaMeSeguro('')).toBe(false);
    expect(esEnlaceWaMeSeguro(null)).toBe(false);
  });

  it('resume correctamente los contadores del historial', () => {
    const resumen = resumirHistorialNotificaciones([
      { ...BASE, id: '1', estado: 'PREPARADA' },
      { ...BASE, id: '2', estado: 'ENVIADA' },
      { ...BASE, id: '3', estado: 'ENTREGADA' },
      { ...BASE, id: '4', estado: 'ENVIADA_MANUAL' },
      { ...BASE, id: '5', estado: 'FALLIDA' },
      { ...BASE, id: '6', estado: 'POR_REVISAR' },
      { ...BASE, id: '7', estado: 'SIN_AUTORIZACION' },
      { ...BASE, id: '8', estado: 'EN_COLA' },
    ]);

    expect(resumen).toEqual({
      total: 8,
      entregadasOEnviadas: 3,
      preparadas: 1,
      conIncidencia: 3,
    });
  });

  it('invoca las rutas de listado con filtros y confirmación manual', async () => {
    const get = vi.fn().mockResolvedValue([]);
    const post = vi.fn().mockResolvedValue({ ...BASE, estado: 'ENVIADA_MANUAL' });
    const api = new ServicioHistorialNotificacionesApi({
      get,
      post,
    } as unknown as ClienteHttp);

    await api.listarNotificaciones();
    expect(get).toHaveBeenLastCalledWith('/api/notificaciones/notificaciones');

    await api.listarNotificaciones({
      estudianteId: 'est-1',
      contactoId: 'c-1',
      canal: 'WHATSAPP_ASISTIDO',
      motivo: 'PROMEDIO_BAJO',
      estado: 'PREPARADA',
    });
    expect(get).toHaveBeenLastCalledWith(
      '/api/notificaciones/notificaciones?estudianteId=est-1&contactoId=c-1&canal=WHATSAPP_ASISTIDO&motivo=PROMEDIO_BAJO&estado=PREPARADA',
    );

    await api.marcarEnviadaManual('n/1', 2);
    expect(post).toHaveBeenCalledWith(
      '/api/notificaciones/notificaciones/n%2F1/marcar-enviada-manual',
      { version: 2 },
    );
  });
});
