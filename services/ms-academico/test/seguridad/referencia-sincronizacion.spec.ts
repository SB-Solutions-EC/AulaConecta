import type { Server } from 'node:http';
import { AplicacionReal, crearAplicacionReal } from './aplicacion-real';
import { ModuloCalificacionesReferencia } from './referencia/modulo-calificaciones-referencia';
import { ModuloMatriculaReferencia } from './referencia/modulo-matricula-referencia';
import { ModuloReferencia } from './referencia/modulo-referencia';
import { ModuloSincronizacionReferencia } from './referencia/modulo-sincronizacion-referencia';
import { construirMundoSincronizacion, MundoSincronizacion, verificarSincronizacion } from './verificar-sincronizacion';

// La suite de seguridad de la sincronización (T1231-A) contra la implementación de referencia, sobre NucleoModule
// (la guardia JWT real, sin los endpoints reales). Si algo falla aquí, el error está en la suite.
describe('Sincronización sin conexión (RNF-01): implementación de referencia', () => {
  let real: AplicacionReal;
  let mundo: MundoSincronizacion;
  const servidor = (): Server => real.servidor();

  beforeAll(async () => {
    real = await crearAplicacionReal([ModuloReferencia, ModuloMatriculaReferencia, ModuloCalificacionesReferencia, ModuloSincronizacionReferencia]);
    mundo = await construirMundoSincronizacion(servidor());
  });

  afterAll(async () => {
    await real.cerrar();
  });

  it('arma el escenario con tres docentes, un estudiante y su representante', () => {
    expect([mundo.asignacionA1, mundo.asignacionA2, mundo.asignacionB1, mundo.matriculaControl].every(Boolean)).toBe(true);
  });

  verificarSincronizacion(servidor, () => mundo);
});
