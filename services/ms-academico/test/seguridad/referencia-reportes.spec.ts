import type { Server } from 'node:http';
import { AplicacionReal, crearAplicacionReal } from './aplicacion-real';
import { ModuloCalificacionesReferencia } from './referencia/modulo-calificaciones-referencia';
import { ModuloMatriculaReferencia } from './referencia/modulo-matricula-referencia';
import { ModuloReferencia } from './referencia/modulo-referencia';
import { ModuloReportesReferencia } from './referencia/modulo-reportes-referencia';
import { construirMundoReportes, MundoReportes, verificarReportes } from './verificar-reportes';

// La suite de acceso a reportes (T1130-A) contra la implementación de referencia, sobre NucleoModule
// (la guardia JWT real, sin los endpoints reales). Si algo falla aquí, el error está en la suite.
describe('Reportes (RF-23 a RF-25, RF-28): implementación de referencia', () => {
  let real: AplicacionReal;
  let mundo: MundoReportes;
  const servidor = (): Server => real.servidor();

  beforeAll(async () => {
    real = await crearAplicacionReal([ModuloReferencia, ModuloMatriculaReferencia, ModuloCalificacionesReferencia, ModuloReportesReferencia]);
    mundo = await construirMundoReportes(servidor());
  });

  afterAll(async () => {
    await real.cerrar();
  });

  it('arma el escenario con las notas de las tres asignaciones', () => {
    expect([mundo.asignacionA1, mundo.asignacionA2, mundo.asignacionB1, mundo.matricula2].every(Boolean)).toBe(true);
  });

  verificarReportes(servidor, () => mundo);
});
