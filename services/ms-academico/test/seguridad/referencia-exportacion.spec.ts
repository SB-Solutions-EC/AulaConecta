import type { Server } from 'node:http';
import { AplicacionReal, crearAplicacionReal } from './aplicacion-real';
import { ModuloCalificacionesReferencia } from './referencia/modulo-calificaciones-referencia';
import { ModuloExportacionReferencia } from './referencia/modulo-exportacion-referencia';
import { ModuloMatriculaReferencia } from './referencia/modulo-matricula-referencia';
import { ModuloReferencia } from './referencia/modulo-referencia';
import { construirMundoExportacion, MundoExportacion, verificarExportacion } from './verificar-exportacion';

// La suite de exportación segura (T1203-A) contra la implementación de referencia, sobre NucleoModule
// (la guardia JWT real, sin los endpoints reales). Si algo falla aquí, el error está en la suite.
describe('Exportación de notas (RF-26): implementación de referencia', () => {
  let real: AplicacionReal;
  let mundo: MundoExportacion;
  const servidor = (): Server => real.servidor();

  beforeAll(async () => {
    real = await crearAplicacionReal([ModuloReferencia, ModuloMatriculaReferencia, ModuloCalificacionesReferencia, ModuloExportacionReferencia]);
    mundo = await construirMundoExportacion(servidor());
  });

  afterAll(async () => {
    await real.cerrar();
  });

  it('arma el escenario con notas en A1, en otra materia y en otro curso', () => {
    expect(mundo.notasA1).toHaveLength(2);
    expect(mundo.notasAjenas).toHaveLength(2);
  });

  verificarExportacion(servidor, () => mundo);
});
