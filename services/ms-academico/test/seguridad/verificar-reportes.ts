import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request, { Response } from 'supertest';
import { cedulaFicticia, palabraFicticia } from './datos-ficticios';
import { Cuerpo } from './endpoints-academicos';
import { tokensRechazados, tokenValido } from './tokens';
import { ActorCalificaciones, construirMundoCalificaciones, MundoCalificaciones } from './verificar-calificaciones';
import { esperarRechazo, ObtenerServidor } from './verificar-endpoint';

// Suite de acceso a reportes por rol (T1130-A; RF-23, RF-24, RF-25, RF-28, RN-17 y RNF-04), según la matriz de
// permisos del documento integrado:
//  - hoja de estándares (RF-23) y valoración de logros (RF-24) de una asignación: el administrador y el docente de
//    esa asignación. 403 para los demás docentes, la secretaría (RN-17: sin acceso a notas), el estudiante y el
//    representante; 403 idéntico para una asignación ajena y una inventada. Cada reporte cuenta solo las notas de
//    esa asignación y ese trimestre;
//  - tablero institucional (RF-25, CU-08): solo el administrador;
//  - mi tablero (RF-28, RF-38): el estudiante ve el suyo y el representante el de su representado; nadie ve el
//    de otro, y el personal del colegio no lo usa.
// En todos, los 13 tokens inválidos responden 401.
//
// Escenario armado por la API (el de la suite de calificaciones, más un segundo estudiante con su representante):
//   curso A: M1 con D1 (asignación A1) y M2 con D2 (A2); estudiantes de control E (con su representante R),
//            E2 (con R2) y tres más; curso B: M1 con D3 (B1) y el estudiante F
//   notas del trimestre 1 en A1: 9,49 (DA), 8 (AA, la de E), 5 (PA) y 3 (NA); en A2: 5 de E; en B1: 4 de F.
// Se aplica igual a la implementación de referencia y a los endpoints reales.

export interface MundoReportes extends MundoCalificaciones {
  estudiante2: ActorCalificaciones;
  matricula2: string;
  representante2: ActorCalificaciones;
}

const ADMIN = `Bearer ${tokenValido(['ADMIN'])}`;
const SECRETARIA = `Bearer ${tokenValido(['SECRETARIA'])}`;

function enviar(servidor: Server, metodo: 'get' | 'post' | 'put', ruta: string, token: string | undefined, cuerpo?: object): Promise<Response> {
  let peticion = request(servidor)[metodo](ruta);
  if (token !== undefined) {
    peticion = peticion.set('Authorization', token);
  }
  return Promise.resolve(cuerpo === undefined ? peticion : peticion.send(cuerpo));
}

/** Todas las celdas con la misma nota: la nota final sale igual a ella (salvo 9,5, que da 9,49 por el truncado). */
const notaPareja = (nota: number): object => ({
  aportesBloque1: [nota, nota],
  aportesBloque2: [nota, nota],
  refuerzo: null,
  notaProyecto: nota,
  notaExamen: nota,
});

export async function construirMundoReportes(servidor: Server): Promise<MundoReportes> {
  const base = await construirMundoCalificaciones(servidor, 3);
  const crear = async (ruta: string, cuerpo: object, token = ADMIN, metodo: 'post' | 'put' = 'post'): Promise<Cuerpo> => {
    const respuesta = await enviar(servidor, metodo, ruta, token, cuerpo);
    if (![200, 201].includes(respuesta.status)) {
      throw new Error(`No se pudo preparar ${ruta}: HTTP ${respuesta.status} ${respuesta.text.slice(0, 300)}`);
    }
    return respuesta.body as Cuerpo;
  };
  const persona = async (tipo: 'ESTUDIANTE' | 'REPRESENTANTE'): Promise<ActorCalificaciones> => {
    const creada = await crear('/personas', { id: randomUUID(), tipo, nombres: palabraFicticia(), apellidos: palabraFicticia(), cedula: cedulaFicticia() });
    const usuarioId = String(creada.usuarioId);
    return { personaId: String(creada.id), usuarioId, token: `Bearer ${tokenValido([tipo], { sub: usuarioId })}` };
  };

  const estudiante2 = await persona('ESTUDIANTE');
  const representante2 = await persona('REPRESENTANTE');
  await crear('/representaciones', { estudianteId: estudiante2.personaId, representanteId: representante2.personaId, parentesco: 'Padre' });
  const matricula2 = String((await crear('/matriculas', { estudianteId: estudiante2.personaId, cursoId: base.cursoA }, SECRETARIA)).id);

  const calificar = (docente: ActorCalificaciones, asignacionId: string, matriculaId: string, nota: number): Promise<Cuerpo> =>
    crear('/calificaciones', { asignacionId, matriculaId, trimestre: 1, ...notaPareja(nota), version: 0 }, docente.token, 'put');
  await calificar(base.docenteMateria, base.asignacionA1, base.matriculasHoja[0], 9.5);
  await calificar(base.docenteMateria, base.asignacionA1, base.matriculaControl, 8);
  await calificar(base.docenteMateria, base.asignacionA1, base.matriculasHoja[1], 5);
  await calificar(base.docenteMateria, base.asignacionA1, base.matriculasHoja[2], 3);
  await calificar(base.docenteOtraMateria, base.asignacionA2, base.matriculaControl, 5);
  await calificar(base.docenteOtroCurso, base.asignacionB1, base.matriculaOtroCurso, 4);

  return { ...base, estudiante2, matricula2, representante2 };
}

export function verificarReportes(obtener: ObtenerServidor, mundo: () => MundoReportes): void {
  const get = (ruta: string, token: string | undefined): Promise<Response> => enviar(obtener(), 'get', ruta, token);
  const docenteSinPersona = (): string => `Bearer ${tokenValido(['DOCENTE'], { sub: randomUUID() })}`;

  describe('Acceso a reportes por rol (RF-23 a RF-25, RF-28)', () => {
    // Hoja de estándares y valoración de logros: mismas reglas de acceso
    const reportesDeAsignacion: [string, string][] = [
      ['Hoja de estándares (RF-23)', '/reportes/estandares'],
      ['Valoración de logros (RF-24)', '/reportes/valoracion-logros'],
    ];
    for (const [nombre, ruta] of reportesDeAsignacion) {
      describe(nombre, () => {
        const de = (asignacionId: string, trimestre: unknown = 1): string => `${ruta}?asignacionId=${asignacionId}&trimestre=${String(trimestre)}`;

        it('el docente de la asignación lo obtiene y solo cuenta las notas de su materia en ese trimestre', async () => {
          const m = mundo();
          const respuesta = await get(de(m.asignacionA1), m.docenteMateria.token);

          expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
          expect(respuesta.body).toMatchObject({ asignacionId: m.asignacionA1, trimestre: 1 });
          if (ruta.endsWith('estandares')) {
            // Las 4 notas de A1; no entran la de E en A2 ni la de F en B1
            expect(respuesta.body.distribucion).toEqual({ DA: 1, AA: 1, PA: 1, NA: 1 });
          } else {
            expect(respuesta.body).toMatchObject({ aprobados: 2, enRiesgo: 2 });
          }
        });

        it('el administrador lo obtiene', async () => {
          const m = mundo();
          const respuesta = await get(de(m.asignacionA1), ADMIN);

          expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
          expect(respuesta.body).toMatchObject({ asignacionId: m.asignacionA1, trimestre: 1 });
        });

        it('en otro trimestre no aparecen las notas del trimestre 1', async () => {
          const m = mundo();
          const respuesta = await get(de(m.asignacionA1, 2), m.docenteMateria.token);

          expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
          if (ruta.endsWith('estandares')) {
            expect(respuesta.body.distribucion).toEqual({ DA: 0, AA: 0, PA: 0, NA: 0 });
          } else {
            expect(respuesta.body).toMatchObject({ aprobados: 0, enRiesgo: 0 });
          }
        });

        const ajenos: [string, (m: MundoReportes) => string][] = [
          ['el docente de otra materia del mismo curso', (m) => m.docenteOtraMateria.token],
          ['el docente de la misma materia en otro curso', (m) => m.docenteOtroCurso.token],
          ['la secretaría (RN-17: sin acceso a notas)', () => SECRETARIA],
          ['un estudiante del curso', (m) => m.estudianteControl.token],
          ['un representante', (m) => m.representanteControl.token],
          ['un docente sin persona registrada', () => docenteSinPersona()],
          ['el docente de la asignación si aún no cambia su clave temporal', (m) => `Bearer ${tokenValido(['DOCENTE'], { sub: m.docenteMateria.usuarioId, debe_cambiar_clave: true })}`],
        ];
        for (const [quien, token] of ajenos) {
          it(`403 · ${quien}`, async () => {
            const m = mundo();
            esperarRechazo(await get(de(m.asignacionA1), token(m)), [403]);
          });
        }

        it('403 · idéntico para una asignación ajena y una inventada (no se puede averiguar cuáles existen)', async () => {
          const m = mundo();
          const ajena = await get(de(m.asignacionA2), m.docenteMateria.token);
          const inventada = await get(de(randomUUID()), m.docenteMateria.token);

          esperarRechazo(ajena, [403]);
          esperarRechazo(inventada, [403]);
          expect({ codigo: ajena.body.codigo, mensaje: ajena.body.mensaje }).toEqual({ codigo: inventada.body.codigo, mensaje: inventada.body.mensaje });
        });

        for (const token of tokensRechazados()) {
          it(`401 con token ${token.nombre}`, async () => {
            esperarRechazo(await get(de(mundo().asignacionA1), token.cabecera), [401]);
          });
        }

        const consultasInvalidas: [string, (m: MundoReportes) => string][] = [
          ['falta la asignación', () => `${ruta}?trimestre=1`],
          ['falta el trimestre', (m) => `${ruta}?asignacionId=${m.asignacionA1}`],
          ['la asignación no es un identificador', () => de("1' OR '1'='1")],
          ['el trimestre es 0', (m) => de(m.asignacionA1, 0)],
          ['el trimestre es 4', (m) => de(m.asignacionA1, 4)],
          ['el trimestre es texto', (m) => de(m.asignacionA1, 'uno')],
        ];
        for (const [problema, consulta] of consultasInvalidas) {
          it(`400 si ${problema}`, async () => {
            const m = mundo();
            esperarRechazo(await get(encodeURI(consulta(m)), m.docenteMateria.token), [400]);
          });
        }
      });
    }

    describe('Tablero institucional (RF-25)', () => {
      const ruta = '/reportes/tablero-institucional';

      it('el administrador lo obtiene con los cursos del colegio', async () => {
        const m = mundo();
        const respuesta = await get(ruta, ADMIN);

        expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
        const cursos = (respuesta.body.cursos as Cuerpo[]).map((c) => c.cursoId);
        expect(cursos).toEqual(expect.arrayContaining([m.cursoA, m.cursoB]));
      });

      const ajenos: [string, (m: MundoReportes) => string][] = [
        ['un docente', (m) => m.docenteMateria.token],
        ['la secretaría', () => SECRETARIA],
        ['un estudiante', (m) => m.estudianteControl.token],
        ['un representante', (m) => m.representanteControl.token],
        ['el administrador si aún no cambia su clave temporal', () => `Bearer ${tokenValido(['ADMIN'], { debe_cambiar_clave: true })}`],
      ];
      for (const [quien, token] of ajenos) {
        it(`403 · ${quien}`, async () => {
          esperarRechazo(await get(ruta, token(mundo())), [403]);
        });
      }

      for (const token of tokensRechazados()) {
        it(`401 con token ${token.nombre}`, async () => {
          esperarRechazo(await get(ruta, token.cabecera), [401]);
        });
      }
    });

    describe('Mi tablero (RF-28, RF-38)', () => {
      const ruta = '/reportes/mi-tablero';
      /** Matrículas que aparecen en las calificaciones del tablero. */
      const matriculasDe = (respuesta: Response): Set<string> => new Set((respuesta.body.calificaciones as Cuerpo[]).map((c) => String(c.matriculaId)));

      it('el estudiante ve su tablero: solo sus notas, y la alerta de la materia con menos de 7', async () => {
        const m = mundo();
        const respuesta = await get(ruta, m.estudianteControl.token);

        expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
        expect(respuesta.body.estudianteId).toBe(m.estudianteControl.personaId);
        expect(matriculasDe(respuesta)).toEqual(new Set([m.matriculaControl]));
        expect(respuesta.body.calificaciones).toHaveLength(2);
        expect(respuesta.body.alertasPromedioBajo).toEqual([expect.objectContaining({ notaFinal: 5 })]);
      });

      it('el representante ve el tablero de su representado', async () => {
        const m = mundo();
        const respuesta = await get(`${ruta}?estudianteId=${m.estudianteControl.personaId}`, m.representanteControl.token);

        expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
        expect(respuesta.body.estudianteId).toBe(m.estudianteControl.personaId);
        expect(matriculasDe(respuesta)).toEqual(new Set([m.matriculaControl]));
      });

      it('el estudiante sin notas ve su tablero vacío, sin datos de otros', async () => {
        const m = mundo();
        const respuesta = await get(ruta, m.estudiante2.token);

        expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
        expect(respuesta.body).toMatchObject({ estudianteId: m.estudiante2.personaId, calificaciones: [], alertasPromedioBajo: [] });
      });

      it('403 · el estudiante pide el tablero de un compañero (o recibe solo el suyo)', async () => {
        const m = mundo();
        const respuesta = await get(`${ruta}?estudianteId=${m.estudiante2.personaId}`, m.estudianteControl.token);

        if (respuesta.status === 200) {
          expect(respuesta.body.estudianteId).toBe(m.estudianteControl.personaId);
          expect(matriculasDe(respuesta)).toEqual(new Set([m.matriculaControl]));
        } else {
          esperarRechazo(respuesta, [403]);
        }
      });

      it('403 · el representante pide el tablero de un estudiante que no representa', async () => {
        const m = mundo();
        esperarRechazo(await get(`${ruta}?estudianteId=${m.estudiante2.personaId}`, m.representanteControl.token), [403]);
      });

      it('403 · el otro representante pide el tablero del estudiante de control', async () => {
        const m = mundo();
        esperarRechazo(await get(`${ruta}?estudianteId=${m.estudianteControl.personaId}`, m.representante2.token), [403]);
      });

      it('403 · idéntico para un estudiante ajeno y uno inventado', async () => {
        const m = mundo();
        const ajeno = await get(`${ruta}?estudianteId=${m.estudiante2.personaId}`, m.representanteControl.token);
        const inventado = await get(`${ruta}?estudianteId=${randomUUID()}`, m.representanteControl.token);

        esperarRechazo(ajeno, [403]);
        esperarRechazo(inventado, [403]);
        expect({ codigo: ajeno.body.codigo, mensaje: ajeno.body.mensaje }).toEqual({ codigo: inventado.body.codigo, mensaje: inventado.body.mensaje });
      });

      it('400 si el representante no indica el estudiante', async () => {
        esperarRechazo(await get(ruta, mundo().representanteControl.token), [400]);
      });

      it('400 si el estudianteId no es un identificador', async () => {
        const m = mundo();
        esperarRechazo(await get(`${ruta}?estudianteId=${encodeURIComponent("1' OR '1'='1")}`, m.representanteControl.token), [400]);
      });

      const personal: [string, (m: MundoReportes) => string][] = [
        ['un docente, con el id de un estudiante de su curso', (m) => m.docenteMateria.token],
        ['la secretaría, con el id de un estudiante', () => SECRETARIA],
      ];
      for (const [quien, token] of personal) {
        it(`403 · ${quien}`, async () => {
          const m = mundo();
          esperarRechazo(await get(`${ruta}?estudianteId=${m.estudianteControl.personaId}`, token(m)), [403]);
        });
      }

      for (const token of tokensRechazados()) {
        it(`401 con token ${token.nombre}`, async () => {
          esperarRechazo(await get(ruta, token.cabecera), [401]);
        });
      }
    });
  });
}
