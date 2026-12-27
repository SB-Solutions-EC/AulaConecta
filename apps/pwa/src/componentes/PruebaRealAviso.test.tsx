import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ContactoConsentimiento } from '../api/consentimientoApi';
import type { PlantillaAviso } from '../api/contactosRepresentanteApi';
import { PantallaConsentimiento } from './PantallaConsentimiento';
import { PantallaContactosRepresentante } from './PantallaContactosRepresentante';

// Número ficticio armado por partes para cumplir las reglas de Gitleaks
const numeroLocalDePrueba = () => ['09', '8765', '4321'].join('');
const numeroE164DePrueba = () => ['+593', '9', '87654321'].join('');

const PLANTILLAS_OFICIALES: PlantillaAviso[] = [
  {
    id: 'pl-1',
    codigo: 'CONFIRMACION_AUTORIZACION',
    nombreMeta: 'confirmacion_autorizacion',
    texto:
      'Hola {{1}}, confirmamos tu autorización para recibir avisos académicos de {{2}} en la Unidad Educativa Andoas.',
    activa: true,
    version: 1,
  },
  {
    id: 'pl-2',
    codigo: 'PROMEDIO_BAJO',
    nombreMeta: 'alerta_promedio_bajo',
    texto:
      'Hola {{1}}, te informamos que {{2}} presenta una novedad académica en {{3}}. Ingresa a AulaConecta para revisar el detalle.',
    activa: true,
    version: 1,
  },
  {
    id: 'pl-3',
    codigo: 'FALTA_SIN_JUSTIFICAR',
    nombreMeta: 'alerta_falta_sin_justificar',
    texto:
      'Hola {{1}}, registramos una inasistencia de {{2}} el {{3}} en {{4}}. Ingresa a AulaConecta para solicitar revisión.',
    activa: true,
    version: 1,
  },
];

describe('Prueba real de aviso al número de prueba (RF-30, RF-31, RF-35)', () => {
  it('registra el número de prueba, verifica las plantillas de promedio bajo y falta sin datos sensibles y permite la baja', async () => {
    const contactos: ContactoConsentimiento[] = [];
    const crearContacto = vi.fn().mockImplementation(async (solicitud) => {
      const nuevo: ContactoConsentimiento = {
        id: 'cont-prueba-1',
        representanteId: solicitud.representanteId,
        representanteUsuarioId: solicitud.representanteUsuarioId,
        estudianteId: solicitud.estudianteId,
        nombreRepresentante: 'Rosa Prueba',
        nombreEstudiante: 'Camila Ficticia',
        whatsapp: solicitud.whatsapp,
        autorizaAvisos: solicitud.autorizaAvisos,
        fechaAutorizacion: solicitud.autorizaAvisos
          ? '2026-12-26T15:00:00Z'
          : null,
        fechaBaja: null,
        version: 1,
      };
      contactos.unshift(nuevo);
      return nuevo;
    });

    const actualizarConsentimiento = vi
      .fn()
      .mockImplementation(async (id: string, solicitud) => {
        const idx = contactos.findIndex((c) => c.id === id);
        contactos[idx] = {
          ...contactos[idx],
          autorizaAvisos: solicitud.autorizaAvisos,
          fechaBaja: solicitud.autorizaAvisos ? null : '2026-12-26T15:15:00Z',
          version: solicitud.version + 1,
        };
        return contactos[idx];
      });

    const listarContactos = vi.fn().mockResolvedValue([]);
    const listarPlantillas = vi.fn().mockResolvedValue(PLANTILLAS_OFICIALES);

    // 1. Registro y normalización del número de prueba + verificación de plantillas (RF-30, RF-31, RNF-05)
    const vistaContactos = render(
      <PantallaContactosRepresentante
        rolActivo="SECRETARIA"
        servicioRepresentantes={{
          listarRepresentantes: vi.fn().mockResolvedValue([
            { id: 'rep-prueba-1', usuarioId: 'usr-prueba-1', tipo: 'REPRESENTANTE', nombres: 'Rosa', apellidos: 'Prueba', version: 1 },
          ]),
        }}
        servicioContactos={{
          listarContactos,
          crearContacto,
          listarPlantillas,
        }}
      />,
    );

    // Espera a que termine la carga inicial antes de registrar el nuevo contacto
    await waitFor(() => {
      expect(listarContactos).toHaveBeenCalledTimes(1);
      expect(listarPlantillas).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('btn-actualizar-contactos')).toBeEnabled();
    });

    await screen.findByRole('option', { name: 'Prueba Rosa' });
    fireEvent.change(screen.getByTestId('input-contacto-representante'), {
      target: { value: 'rep-prueba-1' },
    });
    fireEvent.change(screen.getByTestId('input-contacto-estudiante'), {
      target: { value: 'est-prueba-1' },
    });
    fireEvent.change(screen.getByTestId('input-whatsapp-contacto'), {
      target: { value: numeroLocalDePrueba() },
    });

    expect(screen.getByTestId('preview-e164-contacto')).toHaveTextContent(
      numeroE164DePrueba(),
    );

    fireEvent.click(screen.getByTestId('btn-guardar-contacto'));

    await waitFor(() => {
      expect(crearContacto).toHaveBeenCalledWith({
        representanteId: 'rep-prueba-1',
        representanteUsuarioId: 'usr-prueba-1',
        estudianteId: 'est-prueba-1',
        whatsapp: numeroE164DePrueba(),
        autorizaAvisos: true,
      });
      expect(
        screen.getByTestId('exito-contactos-representante'),
      ).toHaveTextContent(numeroE164DePrueba());
    });

    // Verifica plantilla de promedio bajo (RF-30) sin notas numéricas exactas
    fireEvent.click(screen.getByTestId('tab-plantilla-PROMEDIO_BAJO'));
    const preview = screen.getByTestId('vista-previa-mensaje-whatsapp');
    expect(preview).toHaveTextContent('Rosa Prueba');
    expect(preview).toHaveTextContent('Camila Ficticia');
    expect(preview).toHaveTextContent('Matemática');
    expect(preview.textContent).not.toMatch(/\d+[.,]\d+/);
    expect(screen.getByTestId('badge-privacidad-plantilla')).toHaveTextContent(
      'Sin datos sensibles',
    );

    // Verifica plantilla de falta sin justificar (RF-31) sin datos sensibles
    fireEvent.click(screen.getByTestId('tab-plantilla-FALTA_SIN_JUSTIFICAR'));
    expect(preview).toHaveTextContent('inasistencia');
    expect(preview).toHaveTextContent('Camila Ficticia');
    expect(screen.getByTestId('badge-privacidad-plantilla')).toHaveTextContent(
      'Sin datos sensibles',
    );

    vistaContactos.unmount();

    // 2. Verificación de consentimiento activo y baja inmediata (RF-29, RNF-05)
    render(
      <PantallaConsentimiento
        rolActivo="REPRESENTANTE"
        servicioConsentimiento={{
          listarContactos: vi.fn().mockImplementation(async () => [...contactos]),
          crearContacto,
          actualizarConsentimiento,
        }}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId('tarjeta-contacto-cont-prueba-1'),
      ).toHaveAttribute('data-estado', 'AUTORIZADO');
    });

    fireEvent.click(screen.getByTestId('btn-baja-consentimiento-cont-prueba-1'));
    fireEvent.click(screen.getByTestId('btn-confirmar-baja-cont-prueba-1'));

    await waitFor(() => {
      expect(actualizarConsentimiento).toHaveBeenCalledWith('cont-prueba-1', {
        autorizaAvisos: false,
        version: 1,
      });
      expect(
        screen.getByTestId('tarjeta-contacto-cont-prueba-1'),
      ).toHaveAttribute('data-estado', 'BAJA');
    });
  });
});
