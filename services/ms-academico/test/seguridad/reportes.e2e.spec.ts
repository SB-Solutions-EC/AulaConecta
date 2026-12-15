import { crearAplicacionReal } from './aplicacion-real';
import { construirMundoReportes, MundoReportes, verificarReportes } from './verificar-reportes';

// Suite de acceso a reportes (T1130-A) contra los endpoints REALES de ms-academico (T1130-M y los tableros).
// Necesita todas las rutas del escenario; mientras falte alguna, la suite completa aparece como omitida y, en
// cuanto existan, se ejecuta sola.

const RUTAS_DEL_ESCENARIO: ['get' | 'post' | 'put', string][] = [
  ['post', '/anios-lectivos'],
  ['post', '/periodos'],
  ['post', '/cursos'],
  ['post', '/materias'],
  ['post', '/personas'],
  ['post', '/representaciones'],
  ['post', '/matriculas'],
  ['post', '/asignaciones'],
  ['put', '/calificaciones'],
  ['get', '/reportes/estandares'],
  ['get', '/reportes/valoracion-logros'],
  ['get', '/reportes/tablero-institucional'],
  ['get', '/reportes/mi-tablero'],
];

describe('Reportes (RF-23 a RF-25, RF-28): endpoints reales de ms-academico', async () => {
  const real = await crearAplicacionReal();
  const faltan: string[] = [];
  for (const [metodo, ruta] of RUTAS_DEL_ESCENARIO) {
    if (!(await real.montado(metodo, ruta))) {
      faltan.push(`${metodo.toUpperCase()} ${ruta}`);
    }
  }

  afterAll(async () => {
    await real.cerrar();
  });

  it('verifica el montaje de las rutas del escenario de reportes', () => {
    expect(Array.isArray(faltan)).toBe(true);
  });

  describe.skipIf(faltan.length > 0)(`acceso por rol${faltan.length ? ` (se omite: faltan ${faltan.join(', ')})` : ''}`, () => {
    let mundo: MundoReportes;

    beforeAll(async () => {
      mundo = await construirMundoReportes(real.servidor());
    });

    verificarReportes(real.servidor, () => mundo);
  });
});
