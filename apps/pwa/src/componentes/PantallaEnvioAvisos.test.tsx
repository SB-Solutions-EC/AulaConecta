import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { enlaceWhatsApp, type ServicioEnviosApi } from '../api/enviosApi';
import { PantallaEnvioAvisos } from './PantallaEnvioAvisos';

// Número ficticio armado por partes (Gitleaks)
const NUMERO = '+593' + '9' + '00000001';
const AVISO = {
  id: 'a-1',
  version: 0,
  motivo: 'PROMEDIO_BAJO' as const,
  estudiante: 'Camila Inventada',
  representante: 'Diego Inventado',
  materia: 'Matemática',
  numero: NUMERO,
  mensaje: 'Hola Diego',
  creadaEn: '2027-01-01T10:00:00Z',
};

const servicioFalso = () => ({
  listarPendientes: vi.fn().mockResolvedValue([AVISO]),
  verNumeros: vi.fn().mockResolvedValue({ secretaria: null, vicerrectorado: null }),
  atender: vi.fn().mockResolvedValue({}),
  verRegistro: vi.fn().mockResolvedValue([]),
  cambiarNumero: vi.fn().mockResolvedValue({ secretaria: NUMERO, vicerrectorado: null }),
});

const montar = (rol: 'ADMIN' | 'SECRETARIA', servicio = servicioFalso()) => {
  render(<PantallaEnvioAvisos rolActivo={rol} servicio={servicio as unknown as ServicioEnviosApi} />);
  return servicio;
};

describe('PantallaEnvioAvisos', () => {
  it('abre WhatsApp con el texto editado y registra el envío', async () => {
    const servicio = montar('SECRETARIA');
    const campo = await screen.findByLabelText('Mensaje para Diego Inventado');
    fireEvent.change(campo, { target: { value: 'Hola, texto revisado' } });

    expect(screen.getByRole('link', { name: /abrir whatsapp/i })).toHaveAttribute(
      'href',
      enlaceWhatsApp(NUMERO, 'Hola, texto revisado'),
    );
    fireEvent.click(screen.getByRole('button', { name: /ya lo envié/i }));

    await waitFor(() => expect(screen.getByTestId('contador-pendientes')).toHaveTextContent('Pendientes: 0'));
    expect(servicio.atender).toHaveBeenCalledWith('a-1', 'marcar-enviada-manual', 0, 'Hola, texto revisado');
  });

  it('la secretaría no puede cambiar el número', async () => {
    montar('SECRETARIA');
    await screen.findByText('Pendientes: 1');
    expect(screen.queryByRole('button', { name: /(agregar|cambiar) número/i })).not.toBeInTheDocument();
  });

  it('el vicerrectorado cambia el número solo después de confirmar', async () => {
    const servicio = montar('ADMIN');
    await screen.findByText('Pendientes: 1');
    fireEvent.click(screen.getByRole('button', { name: 'Agregar número de Secretaría' }));
    fireEvent.change(screen.getByLabelText('Nuevo número de Secretaría'), { target: { value: NUMERO } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(servicio.cambiarNumero).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Sí, confirmar' }));

    await waitFor(() => expect(servicio.cambiarNumero).toHaveBeenCalledWith('SECRETARIA', NUMERO, null));
  });

  it.each([
    ['ADMIN', '2'],
    ['SECRETARIA', '1'],
  ] as const)('%s ve el número desde el que le toca enviar', async (rol, final) => {
    const servicio = servicioFalso();
    servicio.verNumeros.mockResolvedValue({ secretaria: 'numero-1', vicerrectorado: 'numero-2' });
    montar(rol, servicio);

    expect(await screen.findByText(/tú envías desde/i)).toHaveTextContent(`numero-${final}`);
  });

  it('muestra en el registro quién envió el aviso', async () => {
    const servicio = servicioFalso();
    servicio.verRegistro.mockResolvedValue([
      { ...AVISO, estado: 'ENVIADA_MANUAL', puesto: 'VICERRECTORADO', atendidaEn: '2027-01-01T12:00:00Z' },
    ]);
    montar('SECRETARIA', servicio);

    expect(await screen.findByText(/registro de envíos \(1\)/i)).toBeInTheDocument();
    expect(screen.getByTestId('registro-envios')).toHaveTextContent('Enviado por Vicerrectorado');
  });

  it('no arma enlaces con un número inválido', () => {
    expect(enlaceWhatsApp('abc', 'hola')).toBeNull();
  });
});
