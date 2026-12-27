import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorHttpApi } from '../api/clienteHttp';
import type { ContactoConsentimiento } from '../api/consentimientoApi';
import type { PersonaAcademica } from '../api/matriculasApi';
import { PantallaConsentimiento } from './PantallaConsentimiento';

// Números ficticios armados por partes para cumplir las reglas de Gitleaks
const CEL_ACTIVO = ['+593', '9', '87654321'].join('');
const CEL_BAJA = ['+593', '9', '91112233'].join('');
const CEL_NUEVO = ['+593', '9', '81234567'].join('');
const CEL_LOCAL_INVALIDO = ['09', '8123', '4567'].join('');

const CONTACTO_ACTIVO: ContactoConsentimiento = {
  id: 'cont-1',
  representanteId: 'rep-1',
  representanteUsuarioId: 'usr-rep-1',
  estudianteId: 'est-1',
  nombreRepresentante: 'Diego Inventado',
  nombreEstudiante: 'Camila Inventado',
  whatsapp: CEL_ACTIVO,
  autorizaAvisos: true,
  fechaAutorizacion: '2026-12-01T14:30:00Z',
  fechaBaja: null,
  version: 1,
};

const CONTACTO_BAJA: ContactoConsentimiento = {
  id: 'cont-2',
  representanteId: 'rep-2',
  representanteUsuarioId: 'usr-rep-2',
  estudianteId: 'est-2',
  nombreRepresentante: 'Elena Ficticia',
  nombreEstudiante: 'Daniel Inventado',
  whatsapp: CEL_BAJA,
  autorizaAvisos: false,
  fechaAutorizacion: '2026-11-20T10:15:00Z',
  fechaBaja: '2026-12-10T16:45:00Z',
  version: 2,
};

const REPRESENTANTES: PersonaAcademica[] = [
  { id: 'rep-3', usuarioId: 'usr-rep-3', tipo: 'REPRESENTANTE', nombres: 'Rosa', apellidos: 'Ficticia', version: 1 },
  { id: 'rep-sin-cuenta', usuarioId: null, tipo: 'REPRESENTANTE', nombres: 'Raúl', apellidos: 'Inventado', version: 1 },
];
const servicioRepresentantes = {
  listarRepresentantes: vi.fn().mockResolvedValue(REPRESENTANTES),
};

describe('PantallaConsentimiento', () => {
  it('muestra contactos enmascarados, permite revelar el número, filtrar y no incluye códigos RF', () => {
    render(
      <PantallaConsentimiento
        omitirCargaRemota
        contactosIniciales={[CONTACTO_ACTIVO, CONTACTO_BAJA]}
      />,
    );

    const pantalla = screen.getByTestId('pantalla-consentimiento');
    expect(pantalla.textContent).not.toMatch(/\bRNF?-\d+\b/);
    expect(screen.getByTestId('kpi-consentimiento-total')).toHaveTextContent('2');
    expect(
      screen.getByTestId('kpi-consentimiento-autorizados'),
    ).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-consentimiento-bajas')).toHaveTextContent('1');

    const tarjeta = screen.getByTestId('tarjeta-contacto-cont-1');
    expect(tarjeta).toHaveTextContent('+593••••••321');
    expect(tarjeta).not.toHaveTextContent(CEL_ACTIVO);

    fireEvent.click(screen.getByTestId('btn-ver-telefono-cont-1'));
    expect(tarjeta).toHaveTextContent(CEL_ACTIVO);

    fireEvent.change(screen.getByTestId('filtro-estado-consentimiento'), {
      target: { value: 'BAJA' },
    });
    expect(
      screen.queryByTestId('tarjeta-contacto-cont-1'),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('tarjeta-contacto-cont-2')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('filtro-estado-consentimiento'), {
      target: { value: 'TODOS' },
    });
    fireEvent.change(screen.getByTestId('input-buscar-consentimiento'), {
      target: { value: 'Camila' },
    });
    expect(screen.getByTestId('tarjeta-contacto-cont-1')).toBeInTheDocument();
    expect(
      screen.queryByTestId('tarjeta-contacto-cont-2'),
    ).not.toBeInTheDocument();
  });

  it('valida formato E.164 y registra un nuevo contacto autorizado con la cuenta del representante', async () => {
    const crearMock = vi.fn().mockResolvedValue({
      ...CONTACTO_ACTIVO,
      id: 'cont-3',
      estudianteId: 'est-3',
      whatsapp: CEL_NUEVO,
    });

    render(
      <PantallaConsentimiento
        rolActivo="SECRETARIA"
        servicioRepresentantes={servicioRepresentantes}
        servicioConsentimiento={{
          listarContactos: vi.fn().mockResolvedValue([]),
          crearContacto: crearMock,
          actualizarConsentimiento: vi.fn(),
        }}
      />,
    );

    await screen.findByRole('option', { name: 'Ficticia Rosa' });
    fireEvent.change(screen.getByTestId('input-representante-consentimiento'), {
      target: { value: 'rep-3' },
    });
    fireEvent.change(screen.getByTestId('input-estudiante-consentimiento'), {
      target: { value: 'est-3' },
    });
    fireEvent.change(screen.getByTestId('input-whatsapp-consentimiento'), {
      target: { value: CEL_LOCAL_INVALIDO },
    });
    fireEvent.click(screen.getByTestId('btn-registrar-consentimiento'));

    expect(
      screen.getByTestId('error-whatsapp-consentimiento'),
    ).toBeInTheDocument();
    expect(crearMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId('input-whatsapp-consentimiento'), {
      target: { value: '+593 98 123 4567' },
    });
    fireEvent.click(screen.getByTestId('btn-registrar-consentimiento'));

    await waitFor(() => {
      expect(crearMock).toHaveBeenCalledWith({
        representanteId: 'rep-3',
        representanteUsuarioId: 'usr-rep-3',
        estudianteId: 'est-3',
        whatsapp: CEL_NUEVO,
        autorizaAvisos: true,
      });
      expect(screen.getByTestId('exito-consentimiento')).toHaveTextContent(
        /autorizados correctamente/i,
      );
    });
  });

  it('permite darse de baja con confirmación, reactivar y maneja conflicto 409', async () => {
    const actualizarMock = vi
      .fn()
      .mockResolvedValueOnce({
        ...CONTACTO_ACTIVO,
        autorizaAvisos: false,
        fechaBaja: '2026-12-26T15:00:00Z',
        version: 2,
      })
      .mockRejectedValueOnce(
        new ErrorHttpApi(409, 'CONFLICTO', 'Versión desactualizada'),
      );

    render(
      <PantallaConsentimiento
        servicioConsentimiento={{
          listarContactos: vi.fn().mockResolvedValue([CONTACTO_ACTIVO]),
          crearContacto: vi.fn(),
          actualizarConsentimiento: actualizarMock,
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('tarjeta-contacto-cont-1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('btn-baja-consentimiento-cont-1'));
    expect(
      screen.getByTestId('confirmacion-baja-cont-1'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('btn-confirmar-baja-cont-1'));
    await waitFor(() => {
      expect(actualizarMock).toHaveBeenCalledWith('cont-1', {
        autorizaAvisos: false,
        version: 1,
      });
      expect(screen.getByTestId('tarjeta-contacto-cont-1')).toHaveAttribute(
        'data-estado',
        'BAJA',
      );
    });

    // Reactivación con conflicto 409
    fireEvent.click(screen.getByTestId('btn-autorizar-consentimiento-cont-1'));
    await waitFor(() => {
      expect(screen.getByTestId('error-consentimiento')).toHaveTextContent(
        /actualizado por otro usuario/i,
      );
    });
  });

  it('usa datos de ejemplo si el servicio no responde', async () => {
    render(
      <PantallaConsentimiento
        servicioConsentimiento={{
          listarContactos: vi.fn().mockRejectedValue(new Error('Offline')),
          crearContacto: vi.fn(),
          actualizarConsentimiento: vi.fn(),
        }}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId('aviso-modo-demo-consentimiento'),
      ).toBeInTheDocument();
    });
  });

  it('no permite el alta si el representante no tiene cuenta vinculada', async () => {
    const crearContacto = vi.fn();
    render(
      <PantallaConsentimiento
        rolActivo="SECRETARIA"
        servicioRepresentantes={servicioRepresentantes}
        servicioConsentimiento={{
          listarContactos: vi.fn().mockResolvedValue([]),
          crearContacto,
          actualizarConsentimiento: vi.fn(),
        }}
      />,
    );

    await screen.findByRole('option', { name: 'Inventado Raúl' });
    fireEvent.change(screen.getByTestId('input-representante-consentimiento'), {
      target: { value: 'rep-sin-cuenta' },
    });
    expect(screen.getByTestId('input-representante-consentimiento-impedimento')).toHaveTextContent(
      /no tiene una cuenta vinculada/i,
    );
    expect(screen.getByTestId('btn-registrar-consentimiento')).toBeDisabled();
    fireEvent.submit(screen.getByTestId('form-nuevo-consentimiento'));
    expect(crearContacto).not.toHaveBeenCalled();
  });

  it('deshabilita el alta y lo explica si no se pueden cargar los representantes', async () => {
    render(
      <PantallaConsentimiento
        rolActivo="SECRETARIA"
        servicioRepresentantes={{
          listarRepresentantes: vi.fn().mockRejectedValue(new Error('Offline')),
        }}
        servicioConsentimiento={{
          listarContactos: vi.fn().mockResolvedValue([]),
          crearContacto: vi.fn(),
          actualizarConsentimiento: vi.fn(),
        }}
      />,
    );

    expect(
      await screen.findByTestId('input-representante-consentimiento-impedimento'),
    ).toHaveTextContent(/No se pudo cargar la lista de representantes/i);
    expect(screen.getByTestId('btn-registrar-consentimiento')).toBeDisabled();
  });

  it('al representante no le muestra el alta ni consulta personas', async () => {
    const listarRepresentantes = vi.fn();
    render(
      <PantallaConsentimiento
        rolActivo="REPRESENTANTE"
        servicioRepresentantes={{ listarRepresentantes }}
        servicioConsentimiento={{
          listarContactos: vi.fn().mockResolvedValue([]),
          crearContacto: vi.fn(),
          actualizarConsentimiento: vi.fn(),
        }}
      />,
    );

    expect(screen.getByTestId('aviso-alta-solo-personal')).toBeInTheDocument();
    expect(screen.queryByTestId('form-nuevo-consentimiento')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
    expect(listarRepresentantes).not.toHaveBeenCalled();
  });
});
