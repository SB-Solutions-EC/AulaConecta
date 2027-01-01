import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ContactoConsentimiento } from '../api/consentimientoApi';
import type { PersonaAcademica } from '../api/matriculasApi';
import { PantallaContactosRepresentante } from './PantallaContactosRepresentante';

// Números ficticios armados por partes para cumplir las reglas de Gitleaks
const CEL_UNO = ['+593', '9', '87654321'].join('');
const CEL_DOS = ['+593', '9', '91112233'].join('');
const CEL_TRES = ['+593', '9', '81234567'].join('');

const CONTACTOS_PRUEBA: ContactoConsentimiento[] = [
  {
    id: 'c-1',
    representanteId: 'rep-1',
    representanteUsuarioId: 'usr-rep-1',
    estudianteId: 'est-1',
    nombreRepresentante: 'Diego Inventado',
    nombreEstudiante: 'Camila Inventado',
    whatsapp: CEL_UNO,
    autorizaAvisos: true,
    fechaAutorizacion: '2026-12-01T14:30:00Z',
    fechaBaja: null,
    version: 1,
  },
  {
    id: 'c-2',
    representanteId: 'rep-2',
    representanteUsuarioId: 'usr-rep-2',
    estudianteId: 'est-2',
    nombreRepresentante: 'Elena Ficticia',
    nombreEstudiante: 'Daniel Inventado',
    whatsapp: CEL_DOS,
    autorizaAvisos: false,
    fechaAutorizacion: '2026-11-20T10:15:00Z',
    fechaBaja: '2026-12-10T16:45:00Z',
    version: 2,
  },
];

const REPRESENTANTES: PersonaAcademica[] = [
  { id: 'rep-3', usuarioId: 'usr-rep-3', tipo: 'REPRESENTANTE', nombres: 'Rosa', apellidos: 'Ficticia', version: 1 },
  { id: 'rep-sin-cuenta', usuarioId: null, tipo: 'REPRESENTANTE', nombres: 'Raúl', apellidos: 'Inventado', version: 1 },
];
const servicioRepresentantes = {
  listarRepresentantes: vi.fn().mockResolvedValue(REPRESENTANTES),
};

describe('PantallaContactosRepresentante', () => {
  it('normaliza celular ecuatoriano, rechaza fijo y registra contacto verificado con la cuenta del representante', async () => {
    const crearMock = vi.fn().mockResolvedValue({
      id: 'c-3',
      representanteId: 'rep-3',
      representanteUsuarioId: 'usr-rep-3',
      estudianteId: 'est-3',
      whatsapp: CEL_TRES,
      autorizaAvisos: true,
      fechaAutorizacion: '2026-12-26T15:00:00Z',
      fechaBaja: null,
      version: 1,
    });

    render(
      <PantallaContactosRepresentante
        servicioRepresentantes={servicioRepresentantes}
        servicioContactos={{
          listarContactos: vi.fn().mockResolvedValue(CONTACTOS_PRUEBA),
          crearContacto: crearMock,
          listarPlantillas: vi.fn().mockResolvedValue([]),
        }}
      />,
    );

    const pantalla = screen.getByTestId('pantalla-contactos-representante');
    expect(pantalla.textContent).not.toMatch(/\bRNF?-\d+\b/);

    await screen.findByRole('option', { name: 'Ficticia Rosa' });
    fireEvent.change(screen.getByTestId('input-contacto-representante'), {
      target: { value: 'rep-3' },
    });
    fireEvent.change(screen.getByTestId('input-contacto-estudiante'), {
      target: { value: 'est-3' },
    });

    // Fijo ecuatoriano rechazado
    fireEvent.change(screen.getByTestId('input-whatsapp-contacto'), {
      target: { value: '+59322345678' },
    });
    fireEvent.click(screen.getByTestId('btn-guardar-contacto'));
    expect(screen.getByTestId('error-whatsapp-contacto')).toHaveTextContent(
      /celular/i,
    );
    expect(crearMock).not.toHaveBeenCalled();

    // Celular local ecuatoriano normalizado en tiempo real
    fireEvent.change(screen.getByTestId('input-whatsapp-contacto'), {
      target: { value: '098 123 4567' },
    });
    expect(screen.getByTestId('preview-e164-contacto')).toHaveTextContent(
      CEL_TRES,
    );

    fireEvent.click(screen.getByTestId('btn-guardar-contacto'));
    await waitFor(() => {
      expect(crearMock).toHaveBeenCalledWith({
        representanteId: 'rep-3',
        representanteUsuarioId: 'usr-rep-3',
        estudianteId: 'est-3',
        whatsapp: CEL_TRES,
        autorizaAvisos: true,
      });
      expect(
        screen.getByTestId('exito-contactos-representante'),
      ).toHaveTextContent(CEL_TRES);
    });
  });

  it('filtra contactos, revela números y alterna la vista previa de las plantillas', () => {
    render(
      <PantallaContactosRepresentante
        omitirCargaRemota
        contactosIniciales={CONTACTOS_PRUEBA}
      />,
    );

    fireEvent.click(screen.getByTestId('btn-ver-numero-c-1'));
    expect(screen.getByTestId('contacto-item-c-1')).toHaveTextContent(CEL_UNO);

    fireEvent.click(screen.getByTestId('btn-previsualizar-contacto-c-2'));
    const preview = screen.getByTestId('vista-previa-mensaje-whatsapp');
    expect(preview).toHaveTextContent('Elena Ficticia');
    expect(preview).toHaveTextContent('Daniel Inventado');

    fireEvent.click(screen.getByTestId('tab-plantilla-PROMEDIO_BAJO'));
    expect(preview).toHaveTextContent('Matemática');
    expect(screen.getByTestId('badge-privacidad-plantilla')).toHaveTextContent(
      'Sin datos sensibles',
    );

    fireEvent.click(screen.getByTestId('tab-plantilla-FALTA_SIN_JUSTIFICAR'));
    expect(preview).toHaveTextContent('falta sin justificar');

    fireEvent.change(screen.getByTestId('input-buscar-contacto'), {
      target: { value: 'Camila' },
    });
    expect(screen.getByTestId('contacto-item-c-1')).toBeInTheDocument();
    expect(
      screen.queryByTestId('contacto-item-c-2'),
    ).not.toBeInTheDocument();
  });

  it('usa datos de ejemplo si ms-notificaciones no está disponible', async () => {
    render(
      <PantallaContactosRepresentante
        servicioRepresentantes={servicioRepresentantes}
        servicioContactos={{
          listarContactos: vi.fn().mockRejectedValue(new Error('Offline')),
          crearContacto: vi.fn(),
          listarPlantillas: vi.fn().mockRejectedValue(new Error('Offline')),
        }}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId('aviso-modo-demo-contactos'),
      ).toBeInTheDocument();
    });
  });

  it('no permite el alta si el representante no tiene cuenta vinculada', async () => {
    const crearContacto = vi.fn();
    render(
      <PantallaContactosRepresentante
        rolActivo="SECRETARIA"
        servicioRepresentantes={servicioRepresentantes}
        servicioContactos={{
          listarContactos: vi.fn().mockResolvedValue([]),
          crearContacto,
          listarPlantillas: vi.fn().mockResolvedValue([]),
        }}
      />,
    );

    await screen.findByRole('option', { name: 'Inventado Raúl' });
    fireEvent.change(screen.getByTestId('input-contacto-representante'), {
      target: { value: 'rep-sin-cuenta' },
    });
    expect(screen.getByTestId('input-contacto-representante-impedimento')).toHaveTextContent(
      /no tiene una cuenta vinculada/i,
    );
    expect(screen.getByTestId('btn-guardar-contacto')).toBeDisabled();
    fireEvent.submit(screen.getByTestId('form-contacto-representante'));
    expect(crearContacto).not.toHaveBeenCalled();
  });

  it('deshabilita el alta y lo explica si no se pueden cargar los representantes', async () => {
    render(
      <PantallaContactosRepresentante
        rolActivo="SECRETARIA"
        servicioRepresentantes={{
          listarRepresentantes: vi.fn().mockRejectedValue(new Error('Offline')),
        }}
        servicioContactos={{
          listarContactos: vi.fn().mockResolvedValue([]),
          crearContacto: vi.fn(),
          listarPlantillas: vi.fn().mockResolvedValue([]),
        }}
      />,
    );

    expect(
      await screen.findByTestId('input-contacto-representante-impedimento'),
    ).toHaveTextContent(/No se pudo cargar la lista de representantes/i);
    expect(screen.getByTestId('btn-guardar-contacto')).toBeDisabled();
  });

  it('al representante no le muestra el alta ni consulta personas', async () => {
    const listarRepresentantes = vi.fn();
    render(
      <PantallaContactosRepresentante
        rolActivo="REPRESENTANTE"
        servicioRepresentantes={{ listarRepresentantes }}
        servicioContactos={{
          listarContactos: vi.fn().mockResolvedValue([]),
          crearContacto: vi.fn(),
          listarPlantillas: vi.fn().mockResolvedValue([]),
        }}
      />,
    );

    expect(screen.getByTestId('aviso-alta-solo-personal')).toBeInTheDocument();
    expect(screen.queryByTestId('form-contacto-representante')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
    expect(listarRepresentantes).not.toHaveBeenCalled();
  });
});
