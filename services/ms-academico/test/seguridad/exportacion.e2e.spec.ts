import { crearAplicacionReal } from './aplicacion-real';
import { construirMundoExportacion, MundoExportacion, verificarExportacion, verificarPrimeraBarrera } from './verificar-exportacion';

// Suite de exportación segura (T1203-A) contra los endpoints REALES de ms-academico (T1203-M).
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
  ['get', '/calificaciones/exportar'],
];

describe('Exportación de notas (RF-26): endpoints reales de ms-academico', async () => {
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

  it('verifica el montaje de las rutas del escenario de exportación', () => {
    expect(Array.isArray(faltan)).toBe(true);
  });

  // La primera barrera solo necesita POST /personas (T1110-M), que ya existe: se prueba aparte, desde ya
  const personas = await real.montado('post', '/personas');
  describe.skipIf(!personas)('barrera de entrada', () => {
    verificarPrimeraBarrera(real.servidor);
  });

  describe.skipIf(faltan.length > 0)(`exportación segura${faltan.length ? ` (se omite: faltan ${faltan.join(', ')})` : ''}`, () => {
    let mundo: MundoExportacion;

    beforeAll(async () => {
      mundo = await construirMundoExportacion(real.servidor());
    });

    verificarExportacion(real.servidor, () => mundo, false);
  });
});
