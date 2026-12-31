import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorHttpApi } from '../api/clienteHttp';
import type { NotificacionHistorial } from '../api/historialNotificacionesApi';
import { PantallaHistorialNotificaciones } from './PantallaHistorialNotificaciones';

const ENLACE_WAME_DEMO = `https://wa.me/${['593', '000000', '101'].join('')}?text=Aviso`;

const ITEMS_PRUEBA: NotificacionHistorial[] = [
  {
    id: 'n-1',
    contactoId: 'c-1',
    plantillaId: 'p-1',
    canal: 'WHATSAPP_ASISTIDO',
    motivo: 'PROMEDIO_BAJO',
    claveAntiduplicado: 'k-1',
    estado: 'PREPARADA',
    enlaceWaMe: ENLACE_WAME_DEMO,
    intentos: 0,
    creadaEn: '2026-12-28T14:00:00Z',
    enviadaEn: null,
    version: 1,
    nombreEstudiante: 'Camila Inventado',
    nombreRepresentante: 'Diego Inventado',
  },
  {
    id: 'n-2',
    contactoId: 'c-2',
    plantillaId: 'p-2',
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
  {
    id: 'n-3',
    contactoId: 'c-3',
    plantillaId: 'p-3',
    canal: 'WHATSAPP_ASISTIDO',
    motivo: 'PROMEDIO_BAJO',
    claveAntiduplicado: 'k-3',
    estado: 'PREPARADA',
    enlaceWaMe: 'javascript:alert(1)',
    intentos: 0,
    creadaEn: '2026-12-26T09:00:00Z',
    enviadaEn: null,
    version: 1,
    nombreEstudiante: 'Sofía Inventada',
    nombreRepresentante: 'Carlos Ficticio',
  },
];

describe('PantallaHistorialNotificaciones', () => {
  it('muestra KPIs, filtra por canal/motivo/estado/búsqueda y no incluye códigos RF', () => {
    render(
      <PantallaHistorialNotificaciones
        omitirCargaRemota
        notificacionesIniciales={ITEMS_PRUEBA}
      />,
    );

    const pantalla = screen.getByTestId('pantalla-historial-notificaciones');
    expect(pantalla.textContent).not.toMatch(/\bRNF?-\d+\b/);
    expect(screen.getByTestId('kpi-notif-total')).toHaveTextContent('3');
    expect(screen.getByTestId('kpi-notif-enviadas')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-notif-preparadas')).toHaveTextContent('2');
    expect(screen.getByTestId('kpi-notif-incidencias')).toHaveTextContent('0');

    // Enlace seguro visible; enlace javascript: bloqueado
    expect(screen.getByTestId('link-wame-n-1')).toHaveAttribute(
      'href',
      ENLACE_WAME_DEMO,
    );
    expect(screen.queryByTestId('link-wame-n-3')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('filtro-canal-notificaciones'), {
      target: { value: 'PUSH' },
    });
    expect(screen.getByTestId('tarjeta-notificacion-n-2')).toBeInTheDocument();
    expect(
      screen.queryByTestId('tarjeta-notificacion-n-1'),
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('filtro-canal-notificaciones'), {
      target: { value: 'TODOS' },
    });
    fireEvent.change(screen.getByTestId('filtro-motivo-notificaciones'), {
      target: { value: 'FALTA_SIN_JUSTIFICAR' },
    });
    expect(screen.getByTestId('tarjeta-notificacion-n-2')).toBeInTheDocument();
    expect(
      screen.queryByTestId('tarjeta-notificacion-n-1'),
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('filtro-motivo-notificaciones'), {
      target: { value: 'TODOS' },
    });
    fireEvent.change(screen.getByTestId('filtro-estado-notificaciones'), {
      target: { value: 'ENTREGADA' },
    });
    expect(screen.getByTestId('tarjeta-notificacion-n-2')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('filtro-estado-notificaciones'), {
      target: { value: 'TODOS' },
    });
    fireEvent.change(screen.getByTestId('input-buscar-notificaciones'), {
      target: { value: 'Camila' },
    });
    expect(screen.getByTestId('tarjeta-notificacion-n-1')).toBeInTheDocument();
    expect(
      screen.queryByTestId('tarjeta-notificacion-n-2'),
    ).not.toBeInTheDocument();
  });

  it('permite confirmar envío manual para docente y maneja conflicto 409', async () => {
    const marcarMock = vi
      .fn()
      .mockResolvedValueOnce({
        ...ITEMS_PRUEBA[0],
        estado: 'ENVIADA_MANUAL',
        enviadaEn: '2026-12-28T15:00:00Z',
        version: 2,
      })
      .mockRejectedValueOnce(
        new ErrorHttpApi(409, 'CONFLICTO', 'Versión vieja'),
      );

    render(
      <PantallaHistorialNotificaciones
        rolActivo="DOCENTE"
        servicioHistorial={{
          listarNotificaciones: vi.fn().mockResolvedValue(ITEMS_PRUEBA),
          marcarEnviadaManual: marcarMock,
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('tarjeta-notificacion-n-1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('btn-confirmar-manual-n-1'));
    await waitFor(() => {
      expect(marcarMock).toHaveBeenCalledWith('n-1', 1);
      expect(screen.getByTestId('tarjeta-notificacion-n-1')).toHaveAttribute(
        'data-estado',
        'ENVIADA_MANUAL',
      );
      expect(
        screen.getByTestId('exito-historial-notificaciones'),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('btn-confirmar-manual-n-3'));
    await waitFor(() => {
      expect(
        screen.getByTestId('error-historial-notificaciones'),
      ).toHaveTextContent(/actualizada por otro usuario/i);
    });
  });

  it('oculta acciones de envío manual al representante y muestra modo demo si falla la red', async () => {
    render(
      <PantallaHistorialNotificaciones
        rolActivo="REPRESENTANTE"
        servicioHistorial={{
          listarNotificaciones: vi.fn().mockRejectedValue(new Error('Offline')),
          marcarEnviadaManual: vi.fn(),
        }}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId('aviso-modo-demo-notificaciones'),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByTestId('btn-confirmar-manual-notif-demo-1'),
    ).not.toBeInTheDocument();
  });
});
