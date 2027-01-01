import { crearAplicacionReal } from './seguridad/aplicacion-real';
import { tokenValido } from './seguridad/tokens';
import { construirMundoReportes, MundoReportes } from './seguridad/verificar-reportes';
import request from 'supertest';

// Los indicadores de los tableros (RF-25, RF-28, RF-38); el acceso por rol lo prueba la suite T1130-A.

describe('Indicadores de los tableros', async () => {
  const real = await crearAplicacionReal();
  let mundo: MundoReportes;
  const get = async (ruta: string, token: string) => {
    const respuesta = await request(real.servidor()).get(ruta).set('Authorization', token);
    expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
    return respuesta.body;
  };
  const admin = `Bearer ${tokenValido(['ADMIN'])}`;

  beforeAll(async () => {
    mundo = await construirMundoReportes(real.servidor());
  });

  afterAll(async () => {
    await real.cerrar();
  });

  it('el tablero institucional promedia las notas por curso y cuenta los estudiantes en riesgo', async () => {
    const tablero = await get('/reportes/tablero-institucional', admin);
    const curso = (id: string) => tablero.cursos.find((c: { cursoId: string }) => c.cursoId === id);
    // Curso A: 9,49, 8, 5 y 3 en una materia y 5 en otra; en riesgo los dos con menos de 7 y el de control por su 5
    expect(curso(mundo.cursoA)).toMatchObject({ promedio: 6.09, enRiesgo: 3 });
    expect(curso(mundo.cursoB)).toMatchObject({ promedio: 4, enRiesgo: 1 });
    // La base la comparten las demás suites
    expect(tablero.totalEstudiantes).toBeGreaterThanOrEqual(6);
  });

  it('mi tablero da el promedio y la materia de cada alerta', async () => {
    const tablero = await get('/reportes/mi-tablero', mundo.estudianteControl.token);
    expect(tablero.promedioGeneral).toBe(6.5);
    expect(tablero.porcentajeAsistencia).toBe(0);
    expect(tablero.alertasPromedioBajo).toEqual([{ materia: expect.any(String), notaFinal: 5 }]);
    expect(tablero.alertasPromedioBajo[0].materia).not.toBe('');
  });

  it('el tablero institucional refleja al momento una nota nueva', async () => {
    const antes = await get('/reportes/tablero-institucional', admin);
    const respuesta = await request(real.servidor())
      .put('/calificaciones')
      .set('Authorization', mundo.docenteOtroCurso.token)
      .send({ asignacionId: mundo.asignacionB1, matriculaId: mundo.matriculaOtroCurso, trimestre: 2, aportesBloque1: [10], aportesBloque2: [10], refuerzo: null, notaProyecto: 10, notaExamen: 10, version: 0 });
    expect(respuesta.status, respuesta.text.slice(0, 300)).toBeLessThan(300);
    const despues = await get('/reportes/tablero-institucional', admin);
    expect(despues.promedioGeneral).toBeGreaterThan(antes.promedioGeneral);
  });
});
