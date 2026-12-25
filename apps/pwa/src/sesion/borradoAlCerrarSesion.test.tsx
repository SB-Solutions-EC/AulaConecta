import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { clienteHttp } from '../api/clienteHttp';
import { borrarDatosLocales, guardar, leer } from '../almacenamiento';
import { CLAVE_CUENTA_LOCAL } from '../almacenamiento/constantes';

// Datos ficticios: ninguna clave ni persona es real
const TABLA = 'cambios-pendientes';
const ID = '00000000-0000-4000-8000-000000000001';

function usuario(id: string, nombreUsuario: string) {
  return {
    status: 'UP',
    accessToken: 'aaaaaaaa',
    tokenType: 'Bearer',
    expiresIn: 900,
    usuario: { id, nombreUsuario, roles: ['DOCENTE'], debeCambiarClave: false, estado: 'ACTIVO', intentosFallidos: 0, version: 1 },
  };
}

/**
 * Servidor simulado: el inicio de sesión responde la cuenta indicada y el resto, lista vacía.
 * Con `sesionExpirada`, la consulta de prueba y la renovación del token responden 401
 * (el cierre de sesión sigue respondiendo bien para no encadenar más 401).
 */
function simularServidor(cuenta: ReturnType<typeof usuario>, sesionExpirada = false): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((url: string) => {
      const esLogin = String(url).includes('/auth/login');
      const rechazada = sesionExpirada && (String(url).includes('/consulta') || String(url).includes('/refresh'));
      const estado = rechazada ? 401 : 200;
      return Promise.resolve({
        ok: estado === 200,
        status: estado,
        json: () => Promise.resolve(esLogin ? cuenta : estado === 200 ? [] : { codigo: 'NO_AUTORIZADO', mensaje: 'x' }),
      });
    }),
  );
}

async function iniciarSesion(nombre: string): Promise<void> {
  fireEvent.change(screen.getByLabelText(/^Usuario$/i), { target: { value: nombre } });
  fireEvent.change(screen.getByLabelText(/^Contraseña$/i), { target: { value: 'aaaaaaaa' } });
  fireEvent.click(screen.getByTestId('boton-enviar-login'));
  await waitFor(() => expect(screen.getByTestId('usuario-sesion-activa')).toBeInTheDocument());
}

const basesAbiertas = async () => (await indexedDB.databases()).length;

describe('Borrado de datos locales al cerrar sesión (RNF-01)', () => {
  beforeEach(async () => {
    await borrarDatosLocales();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('el cierre manual elimina los datos cifrados, la clave y las claves de storage', async () => {
    simularServidor(usuario('u1', 'rosa.ficticia'));
    render(<App />);
    await iniciarSesion('rosa.ficticia');
    await guardar(TABLA, ID, { nota: 'dato de prueba' });
    expect(await basesAbiertas()).toBeGreaterThan(0);

    fireEvent.click(screen.getByTestId('boton-cerrar-sesion'));

    await waitFor(async () => expect(await basesAbiertas()).toBe(0));
    expect(localStorage.getItem(CLAVE_CUENTA_LOCAL)).toBeNull();
    expect(await leer(TABLA, ID)).toBeUndefined();
  });

  it('la expiración por inactividad también borra los datos locales', async () => {
    simularServidor(usuario('u1', 'rosa.ficticia'));
    render(<App tiempoInactividadMs={300} />);
    await iniciarSesion('rosa.ficticia');
    await guardar(TABLA, ID, { nota: 'dato de prueba' });

    await waitFor(() => expect(screen.getByTestId('aviso-cierre-sesion')).toHaveTextContent(/por inactividad/i));
    await waitFor(async () => expect(await basesAbiertas()).toBe(0));
  });

  it('una respuesta 401 del servidor (sesión expirada) también borra los datos locales', async () => {
    simularServidor(usuario('u1', 'rosa.ficticia'), true);
    render(<App />);
    await iniciarSesion('rosa.ficticia');
    await guardar(TABLA, ID, { nota: 'dato de prueba' });

    await act(async () => {
      await clienteHttp.get('/api/identidad/consulta').catch(() => undefined);
    });

    await waitFor(() => expect(screen.getByTestId('aviso-cierre-sesion')).toBeInTheDocument());
    await waitFor(async () => expect(await basesAbiertas()).toBe(0));
  });

  it('al entrar con otra cuenta no queda nada de la anterior', async () => {
    // La cuenta anterior dejó datos y su sesión se cortó sin pasar por el cierre (p. ej. se cerró la pestaña)
    localStorage.setItem(CLAVE_CUENTA_LOCAL, 'u1');
    await guardar(TABLA, ID, { nota: 'dato de la cuenta anterior' });

    simularServidor(usuario('u2', 'hugo.ficticio'));
    render(<App />);
    await iniciarSesion('hugo.ficticio');

    await waitFor(() => expect(localStorage.getItem(CLAVE_CUENTA_LOCAL)).toBe('u2'));
    expect(await leer(TABLA, ID)).toBeUndefined();
  });
});
