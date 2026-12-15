import type { Server } from 'node:http';
import { AplicacionReal, crearAplicacionReal } from './aplicacion-real';
import { ModuloCalificacionesReferencia } from './referencia/modulo-calificaciones-referencia';
import { ModuloMatriculaReferencia } from './referencia/modulo-matricula-referencia';
import { ModuloReferencia } from './referencia/modulo-referencia';
import { ModuloReportesReferencia } from './referencia/modulo-reportes-referencia';
import { construirMundoValoracion, cursoDeLaHoja, MundoValoracion, verificarValoracion } from './verificar-valoracion';

// La suite de valoración de logros (T1201-A) contra la implementación de referencia, sobre NucleoModule
// (la guardia JWT real, sin los endpoints reales). Si algo falla aquí, el error está en la suite.
describe('Valoración de logros (RF-24): implementación de referencia', () => {
  let real: AplicacionReal;
  let mundo: MundoValoracion;
  const servidor = (): Server => real.servidor();

  beforeAll(async () => {
    real = await crearAplicacionReal([ModuloReferencia, ModuloMatriculaReferencia, ModuloCalificacionesReferencia, ModuloReportesReferencia]);
    mundo = await construirMundoValoracion(servidor());
  });

  afterAll(async () => {
    await real.cerrar();
  });

  it('matricula los 30 estudiantes del curso de la hoja y registra las notas que admite el contrato', () => {
    expect(mundo.estudiantes).toHaveLength(cursoDeLaHoja().ids.length);
    expect(mundo.estudiantes.filter((e) => e.calificacion).length).toBeGreaterThan(25);
  });

  verificarValoracion(servidor, () => mundo);
});
