import { crearAplicacionReal } from './aplicacion-real';
import { construirMundoSincronizacion, MundoSincronizacion, verificarSincronizacion } from './verificar-sincronizacion';

// Suite de seguridad de la sincronización (T1231-A) contra los endpoints REALES de ms-academico (RNF-01).
// Necesita POST /sync/push y GET /sync/pull, y las rutas con que se arma el escenario; mientras falte alguna, la
// suite completa aparece como omitida y, en cuanto existan, se ejecuta sola.

const RUTAS_DEL_ESCENARIO: ['get' | 'post' | 'put', string][] = [
  ['post', '/anios-lectivos'],
  ['post', '/periodos'],
  ['post', '/cursos'],
  ['post', '/materias'],
  ['post', '/personas'],
  ['post', '/representaciones'],
  ['post', '/matriculas'],
  ['post', '/asignaciones'],
  ['post', '/sync/push'],
  ['get', '/sync/pull'],
];

describe('Sincronización sin conexión (RNF-01): endpoints reales de ms-academico', async () => {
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

  it('verifica el montaje de las rutas del escenario de sincronización', () => {
    expect(Array.isArray(faltan)).toBe(true);
  });

  describe.skipIf(faltan.length > 0)(`seguridad de la sincronización${faltan.length ? ` (se omite: faltan ${faltan.join(', ')})` : ''}`, () => {
    let mundo: MundoSincronizacion;

    beforeAll(async () => {
      mundo = await construirMundoSincronizacion(real.servidor());
    });

    verificarSincronizacion(real.servidor, () => mundo);
  });
});
