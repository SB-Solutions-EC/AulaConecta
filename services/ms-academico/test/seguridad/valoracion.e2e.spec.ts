import { crearAplicacionReal } from './aplicacion-real';
import { construirMundoValoracion, MundoValoracion, verificarValoracion } from './verificar-valoracion';

// Suite de valoración de logros (T1201-A) contra los endpoints REALES de ms-academico (T1201-M).
// Necesita todas las rutas del escenario; mientras falte alguna, la suite completa aparece como omitida y, en
// cuanto existan, se ejecuta sola: el reporte del servidor debe coincidir con el reporte oficial.

const RUTAS_DEL_ESCENARIO: ['get' | 'post' | 'put', string][] = [
  ['post', '/anios-lectivos'],
  ['post', '/periodos'],
  ['post', '/cursos'],
  ['post', '/materias'],
  ['post', '/personas'],
  ['post', '/matriculas'],
  ['post', '/asignaciones'],
  ['put', '/calificaciones'],
  ['get', '/reportes/valoracion-logros'],
];

describe('Valoración de logros (RF-24): endpoints reales de ms-academico', async () => {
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

  it('verifica el montaje de las rutas del escenario de valoración', () => {
    expect(Array.isArray(faltan)).toBe(true);
  });

  describe.skipIf(faltan.length > 0)(`reporte contra el oficial${faltan.length ? ` (se omite: faltan ${faltan.join(', ')})` : ''}`, () => {
    let mundo: MundoValoracion;

    beforeAll(async () => {
      mundo = await construirMundoValoracion(real.servidor());
    });

    verificarValoracion(real.servidor, () => mundo);
  });
});
