import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { obtenerModulosPorRol, tienePermisoRuta } from './rutas/rutasProtegidas';

// Datos de prueba ficticios: ninguna clave ni persona es real
const CLAVE_TEMPORAL_FICTICIA = 'temporal-de-prueba';
const CLAVE_PERSONAL_PRUEBA = 'aaaaaaaa';
const TOKEN_SIMULADO = 'aaaaaaaa';

const ALERTA_CAMILA = {
  calificacionId: '00000000-0000-4000-8000-0000000000a1',
  estudiante: { id: '00000000-0000-4000-8000-0000000000e1', nombres: 'Camila', apellidos: 'Ficticia Ruiz' },
  materia: { id: '00000000-0000-4000-8000-0000000000b1', nombre: 'Matemática' },
  curso: { id: '00000000-0000-4000-8000-0000000000c1', nivel: '8vo EGB', paralelo: 'A' },
  trimestre: 1,
  notaFinal: 5.32,
  cualitativo: 'C-',
};

const RUTAS_CATALOGO = [
  '/anios-lectivos', '/periodos', '/cursos', '/materias', '/personas', '/asignaciones', '/matriculas', '/calificaciones',
  '/asistencias', '/comportamientos', '/parametros', '/reportes', '/tareas', '/entregas', '/contactos', '/planificaciones',
];

/** Servidor simulado: inicio de sesión con los roles indicados y las alertas que se le pasen. */
function simularServidor(roles: string[], alertas: unknown[] = [], debeCambiarClave = false, notas: unknown[] = [], planes: unknown[] = []): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((url: string) => {
      const texto = String(url);
      let cuerpo: unknown;
      if (texto.includes('/alertas')) {
        cuerpo = alertas;
      } else if (texto.includes('/notas-tareas')) {
        cuerpo = notas;
      } else if (texto.includes('/planificaciones')) {
        cuerpo = planes;
      } else if (RUTAS_CATALOGO.some((ruta) => texto.includes(ruta))) {
        cuerpo = [];
      } else {
        cuerpo = {
          status: 'UP',
          accessToken: TOKEN_SIMULADO,
          tokenType: 'Bearer',
          expiresIn: 900,
          usuario: {
            id: '00000000-0000-0000-0000-000000000001',
            nombreUsuario: 'rosa.ficticia',
            roles,
            debeCambiarClave,
            estado: 'ACTIVO',
            intentosFallidos: 0,
            version: 1,
          },
        };
      }
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(cuerpo) });
    }),
  );
}

async function iniciarSesion(clave = CLAVE_PERSONAL_PRUEBA): Promise<void> {
  fireEvent.change(screen.getByLabelText(/^Usuario$/i), { target: { value: 'rosa.ficticia' } });
  fireEvent.change(screen.getByLabelText(/^Contraseña$/i), { target: { value: clave } });
  fireEvent.click(screen.getByTestId('boton-enviar-login'));
  await waitFor(() => {
    expect(screen.queryByTestId('pantalla-inicio-sesion')).not.toBeInTheDocument();
  });
}

describe('App de AulaConecta: acceso, menú por rol y alertas al ingresar', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('sin sesión', () => {
    beforeEach(() => simularServidor(['ADMIN']));

    it('arranca en el inicio de sesión, sin usuario de ejemplo, sin menú ni referencias técnicas', () => {
      render(<App />);

      expect(screen.getByTestId('pantalla-inicio-sesion')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: /Inicia sesión/i })).toBeInTheDocument();
      expect(screen.queryByTestId('menu-lateral-rol')).not.toBeInTheDocument();
      expect(screen.queryByTestId('usuario-sesion-activa')).not.toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/RF-\d|RNF-\d|JWT|Argon2|ana\.perez/);
    });
  });

  describe('administración', () => {
    beforeEach(() => simularServidor(['ADMIN', 'SECRETARIA']));

    it('el menú solo muestra los módulos del rol activo y navega a cada pantalla', async () => {
      render(<App />);
      await iniciarSesion();

      expect(screen.getByTestId('usuario-sesion-activa')).toHaveTextContent('Rosa Ficticia');
      expect(screen.getByTestId('vista-inicio')).toBeInTheDocument();

      const rutas: [string, string][] = [
        ['personal-docente', 'pantalla-docentes'],
        ['tablero-administrador', 'pantalla-tablero-administrador'],
        ['matriculas', 'pantalla-matricula'],
        ['importacion-nominas', 'pantalla-importacion'],
        ['parametros-colegio', 'pantalla-parametros'],
        ['configuracion-academica', 'pantalla-configuracion-academica'],
        ['planificaciones-erca', 'pantalla-planificacion'],
        ['importador-calificaciones', 'pantalla-importador-calificaciones'],
        ['hoja-estandares', 'pantalla-estandares'],
        ['valoracion-logros', 'pantalla-valoracion-logros'],
        ['avisos-notificaciones', 'pantalla-historial-notificaciones'],
      ];
      for (const [modulo, pantalla] of rutas) {
        fireEvent.click(screen.getByTestId(`nav-item-${modulo}`));
        await waitFor(() => {
          expect(screen.getByTestId(pantalla)).toBeInTheDocument();
        });
      }

      // Los módulos que aún no tienen pantalla no aparecen en el menú
      expect(screen.queryByTestId('nav-item-auditoria-seguridad')).not.toBeInTheDocument();
    });

    it('cambiar de rol desde el menú de usuario cambia el menú y vuelve al inicio', async () => {
      render(<App />);
      await iniciarSesion();

      fireEvent.change(screen.getByTestId('selector-rol'), { target: { value: 'SECRETARIA' } });

      expect(screen.getByTestId('vista-inicio')).toBeInTheDocument();
      expect(screen.getByTestId('nav-item-matriculas')).toBeInTheDocument();
      expect(screen.queryByTestId('nav-item-configuracion-academica')).not.toBeInTheDocument();
      // La secretaría no ve notas: sin campana de alertas
      expect(screen.queryByTestId('boton-alertas')).not.toBeInTheDocument();
    });
  });

  describe('alerta de promedio bajo al ingresar', () => {
    it('al docente le aparece al ingresar, con el estudiante, la materia y la nota, y lo lleva a la libreta', async () => {
      simularServidor(['DOCENTE'], [ALERTA_CAMILA]);
      render(<App />);
      await iniciarSesion();

      const modal = await screen.findByTestId('modal-alertas');
      const item = within(modal).getByTestId('alerta-item');
      expect(item).toHaveTextContent('Camila Ficticia Ruiz');
      expect(item).toHaveTextContent('Matemática');
      expect(item).toHaveTextContent('5.32');
      expect(screen.getByTestId('boton-alertas')).toHaveAccessibleName(/Alertas académicas: 1/);

      fireEvent.click(within(modal).getByRole('button', { name: /Abrir libreta/i }));
      await waitFor(() => {
        expect(screen.getByTestId('pantalla-libreta-calificaciones')).toBeInTheDocument();
      });
      expect(screen.queryByTestId('modal-alertas')).not.toBeInTheDocument();
    });

    it('el estudiante ve la materia (no su propio nombre); "Entendido" cierra y la campana la vuelve a abrir', async () => {
      simularServidor(['ESTUDIANTE'], [ALERTA_CAMILA]);
      render(<App />);
      await iniciarSesion();

      const modal = await screen.findByTestId('modal-alertas');
      expect(within(modal).getByTestId('alerta-item')).toHaveTextContent('Matemática');
      expect(within(modal).getByTestId('alerta-item')).not.toHaveTextContent('Camila');

      expect(screen.getByTestId('boton-alertas')).toHaveAccessibleName(/Alertas académicas: 1/);
      fireEvent.click(within(modal).getByRole('button', { name: /Entendido/i }));
      expect(screen.queryByTestId('modal-alertas')).not.toBeInTheDocument();
      // Ya vista: la campana queda sin pendientes, pero el aviso sigue en el inicio y en el menú del tablero
      expect(screen.getByTestId('boton-alertas')).toHaveAccessibleName('Alertas académicas');
      expect(screen.getByTestId('aviso-alertas-inicio')).toHaveTextContent(/Tienes 1 materia con promedio menor a 7/);
      expect(screen.getByTestId('contador-menu-seguimiento-estudiantil')).toHaveTextContent('1');

      fireEvent.click(screen.getByTestId('boton-alertas'));
      expect(screen.getByTestId('modal-alertas')).toBeInTheDocument();
    });

    it('al estudiante no le vuelve a saltar una alerta que ya vio, pero sí una nueva o con otra nota', async () => {
      window.localStorage.clear();
      simularServidor(['ESTUDIANTE'], [ALERTA_CAMILA]);
      const primera = render(<App />);
      await iniciarSesion();
      fireEvent.click(within(await screen.findByTestId('modal-alertas')).getByRole('button', { name: /Entendido/i }));
      primera.unmount();

      // Segundo ingreso con la misma alerta: sin ventana y sin pendiente en la campana; el aviso sigue en el inicio
      const segunda = render(<App />);
      await iniciarSesion();
      await screen.findByTestId('aviso-alertas-inicio');
      expect(screen.queryByTestId('modal-alertas')).not.toBeInTheDocument();
      expect(screen.getByTestId('boton-alertas')).toHaveAccessibleName('Alertas académicas');
      segunda.unmount();

      // La nota cambió (sigue baja): es una alerta nueva y vuelve a saltar
      simularServidor(['ESTUDIANTE'], [{ ...ALERTA_CAMILA, notaFinal: 4.1 }]);
      render(<App />);
      await iniciarSesion();
      expect(await screen.findByTestId('modal-alertas')).toHaveTextContent('4.10');
    });

    it('sin alertas no aparece la ventana y el representante no ve la franja de atención', async () => {
      simularServidor(['REPRESENTANTE'], []);
      render(<App />);
      await iniciarSesion();

      await screen.findByTestId('panel-representante');
      expect(screen.queryByTestId('modal-alertas')).not.toBeInTheDocument();
      expect(screen.queryByTestId('banda-atencion-representante')).not.toBeInTheDocument();
    });

    it('al representante la alerta le llega con más impacto: nombre en la ventana, franja roja y tarjeta en riesgo', async () => {
      simularServidor(['REPRESENTANTE'], [ALERTA_CAMILA]);
      render(<App />);
      await iniciarSesion();

      const modal = await screen.findByTestId('modal-alertas');
      expect(within(modal).getByRole('heading')).toHaveTextContent('Atención: Camila tiene notas bajas');
      fireEvent.click(within(modal).getByRole('button', { name: /Entendido/i }));

      expect(screen.getByTestId('banda-atencion-representante')).toHaveTextContent('Camila necesita tu atención');
      expect(screen.getByTestId(`tarjeta-representado-${ALERTA_CAMILA.estudiante.id}`)).toHaveAttribute('data-estado', 'atencion');
      expect(screen.getByTestId('contador-menu-vista-representante')).toHaveTextContent('1');
    });
  });

  describe('clave temporal', () => {
    it('obliga a crear la contraseña antes de entrar y luego muestra el inicio', async () => {
      simularServidor(['DOCENTE'], [], true);
      render(<App />);
      fireEvent.change(screen.getByLabelText(/^Usuario$/i), { target: { value: 'rosa.ficticia' } });
      fireEvent.change(screen.getByLabelText(/^Contraseña$/i), { target: { value: CLAVE_TEMPORAL_FICTICIA } });
      fireEvent.click(screen.getByTestId('boton-enviar-login'));

      await screen.findByTestId('vista-cambio-clave-obligatorio');
      expect(screen.queryByTestId('menu-lateral-rol')).not.toBeInTheDocument();

      // El servidor confirma el cambio: la cuenta ya no tiene clave temporal pendiente
      simularServidor(['DOCENTE'], [], false);
      fireEvent.change(screen.getByLabelText(/^Clave temporal$/i), { target: { value: CLAVE_TEMPORAL_FICTICIA } });
      fireEvent.change(screen.getByLabelText(/^Nueva contraseña/i), { target: { value: CLAVE_PERSONAL_PRUEBA } });
      fireEvent.change(screen.getByLabelText(/Confirmar nueva contraseña/i), { target: { value: CLAVE_PERSONAL_PRUEBA } });
      fireEvent.click(screen.getByTestId('boton-guardar-cambio-clave'));

      await screen.findByTestId('vista-inicio');
    });
  });

  it('las reglas de permisos por rol siguen intactas', () => {
    expect(tienePermisoRuta('ADMIN', '/configuracion-academica')).toBe(true);
    expect(tienePermisoRuta('DOCENTE', '/configuracion-academica')).toBe(false);
    expect(tienePermisoRuta('SECRETARIA', '/calificaciones')).toBe(false);
    expect(obtenerModulosPorRol('ESTUDIANTE').map((m) => m.ruta)).toContain('/seguimiento');
    expect(obtenerModulosPorRol('DOCENTE').map((m) => m.id)).toContain('avisos-notificaciones');
    expect(obtenerModulosPorRol('DOCENTE').map((m) => m.id)).not.toContain('auditoria-seguridad');
  });
});

describe('aviso de nueva nota de tareas (RF-20)', () => {
  const NOTA = {
    id: 'ent-1',
    tareaId: 'tar-1',
    matriculaId: 'mat-1',
    nota: 8.5,
    retroalimentacion: 'Buen trabajo.',
    version: 1,
    calificadoEn: '2026-12-16T15:00:00.000Z',
    tarea: { id: 'tar-1', titulo: 'Taller de fracciones', tipo: 'TAREA', fechaEntrega: '2026-12-10' },
    materia: { id: 'mat', nombre: 'Matemática' },
    estudiante: { id: 'est-1', nombres: 'Camila', apellidos: 'Inventado Ruiz' },
  };

  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('al estudiante le avisa la nota nueva una sola vez; si el docente la corrige, vuelve a avisar', async () => {
    simularServidor(['ESTUDIANTE'], [], false, [NOTA]);
    const primera = render(<App />);
    await iniciarSesion();

    const modal = await screen.findByTestId('modal-alertas');
    expect(within(modal).getByRole('heading')).toHaveTextContent('Nueva nota registrada');
    expect(within(modal).getByTestId('nota-nueva-item')).toHaveTextContent(/Taller de fracciones.*Matemática · Tarea.*8\.50/);
    expect(screen.getByTestId('boton-alertas')).toHaveAccessibleName(/Alertas académicas: 1/);

    fireEvent.click(within(modal).getByRole('button', { name: /Entendido/i }));
    expect(screen.getByTestId('boton-alertas')).toHaveAccessibleName('Alertas académicas');
    primera.unmount();

    const segunda = render(<App />);
    await iniciarSesion();
    await screen.findByTestId('vista-inicio');
    expect(screen.queryByTestId('modal-alertas')).not.toBeInTheDocument();
    segunda.unmount();

    simularServidor(['ESTUDIANTE'], [], false, [{ ...NOTA, nota: 9, version: 2 }]);
    render(<App />);
    await iniciarSesion();
    expect(await screen.findByTestId('nota-nueva-item')).toHaveTextContent('9.00');
  });

  it('al representante le avisa con el nombre de su representado, junto a las alertas', async () => {
    simularServidor(['REPRESENTANTE'], [ALERTA_CAMILA], false, [NOTA]);
    render(<App />);
    await iniciarSesion();

    const modal = await screen.findByTestId('modal-alertas');
    expect(within(modal).getByTestId('notas-nuevas')).toHaveTextContent(/Notas nuevas.*Taller de fracciones.*Camila · Matemática/);
    expect(screen.getByTestId('boton-alertas')).toHaveAccessibleName(/Alertas académicas: 2/);
  });

  it('una nota de tarea menor a 7 se avisa en rojo, primero y con la nota en el título', async () => {
    simularServidor(['ESTUDIANTE'], [], false, [NOTA, { ...NOTA, id: 'ent-2', nota: 5.5, tarea: { ...NOTA.tarea, id: 'tar-2', titulo: 'Prueba de ecuaciones', tipo: 'PRUEBA' } }]);
    render(<App />);
    await iniciarSesion();

    const modal = await screen.findByTestId('modal-alertas');
    expect(within(modal).getByRole('heading')).toHaveTextContent('Sacaste 5.50 en Prueba de ecuaciones');
    const items = within(modal).getAllByTestId('nota-nueva-item');
    expect(items.map((i) => i.dataset.baja)).toEqual(['si', 'no']);
    expect(items[0]).toHaveTextContent(/Por debajo de 7/);
  });

  it('el docente no consulta notas de tareas', async () => {
    simularServidor(['DOCENTE'], [], false, [NOTA]);
    render(<App />);
    await iniciarSesion();
    await screen.findByTestId('vista-inicio');

    const llamadas = (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((c) => String(c[0]));
    expect(llamadas.some((u) => u.includes('/notas-tareas'))).toBe(false);
    expect(screen.queryByTestId('modal-alertas')).not.toBeInTheDocument();
  });
});

describe('aviso de planificaciones que esperan una acción', () => {
  const PLAN = {
    id: 'plan-1',
    asignacionId: 'asig-1',
    unidad: 1,
    titulo: 'Números enteros',
    estado: 'CON_OBSERVACIONES',
    datosInformativos: {},
    semanas: [],
    observaciones: [],
    version: 4,
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('a la docente le avisa en el inicio y la campana que su planificación fue devuelta', async () => {
    simularServidor(['DOCENTE'], [], false, [], [PLAN]);
    render(<App />);
    await iniciarSesion();

    const aviso = await screen.findByTestId('aviso-planificaciones');
    expect(aviso).toHaveTextContent('Tu planificación «Números enteros» fue devuelta con observaciones');
    expect(screen.getByTestId('boton-alertas')).toHaveAccessibleName(/Alertas académicas: 1/);
    const llamadas = (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((c) => String(c[0]));
    expect(llamadas.some((u) => u.includes('/planificaciones?estado=CON_OBSERVACIONES'))).toBe(true);

    fireEvent.click(within(aviso).getByRole('button', { name: /Corregir/i }));
    expect(await screen.findByText(/Planificación curricular/)).toBeInTheDocument();
  });

  it('al vicerrectorado le avisa cuántas esperan revisión; sin pendientes no hay aviso', async () => {
    simularServidor(['ADMIN'], [], false, [], [{ ...PLAN, estado: 'EN_REVISION' }, { ...PLAN, id: 'plan-2', unidad: 2, titulo: 'Fracciones', estado: 'EN_REVISION' }]);
    const conPendientes = render(<App />);
    await iniciarSesion();
    expect(await screen.findByTestId('aviso-planificaciones')).toHaveTextContent(/2 planificaciones esperan tu revisión.*Unidad 2 · Fracciones/);
    conPendientes.unmount();

    simularServidor(['ADMIN']);
    render(<App />);
    await iniciarSesion();
    await screen.findByTestId('vista-inicio');
    expect(screen.queryByTestId('aviso-planificaciones')).not.toBeInTheDocument();
  });
});
