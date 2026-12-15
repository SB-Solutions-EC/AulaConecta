import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { resolve } from 'node:path';
import request, { Response } from 'supertest';
import { cedulaFicticia, palabraFicticia } from './datos-ficticios';
import { ANIOS_LECTIVOS, Cuerpo, MATERIAS } from './endpoints-academicos';
import { tokenValido } from './tokens';
import { casosParaServidor } from './verificar-calificaciones';
import { ObtenerServidor } from './verificar-endpoint';

// Suite de la valoración de logros contra el reporte oficial (RF-24, T1201-A, indicador I-05).
// Toma un curso de la hoja oficial anonimizada (8vo EGB A: 30 estudiantes con notas generadas), registra sus notas
// por la API con el docente de la materia y pide GET /reportes/valoracion-logros. El reporte del SERVIDOR debe
// coincidir con el oráculo de fracciones exactas (packages/calculo-notas/casos/valoracion-hoja-oficial.json):
// cantidad y porcentaje de cada nivel (Dominan, Alcanzan, Iniciado, No iniciado, Retirados o sin nota), total,
// refuerzo y promedio de la asignatura. Los estudiantes de la hoja sin proyecto o sin examen no tienen nota y
// quedan en «retirados o sin nota», igual que en el reporte del colegio.
// También: el trimestre sin notas da el reporte vacío con aviso (RF-24), y al bajar una nota el reporte cambia.
// Quién puede pedir el reporte lo prueba la suite de acceso a reportes (T1130-A).

const VALORACION = resolve(__dirname, '../../../../packages/calculo-notas/casos/valoracion-hoja-oficial.json');
const HOJA = resolve(__dirname, '../../../../packages/calculo-notas/casos/hoja-oficial-anonimizada.json');
const CURSO = '8vo EGB A';
const ADMIN = `Bearer ${tokenValido(['ADMIN'])}`;
const SECRETARIA = `Bearer ${tokenValido(['SECRETARIA'])}`;

interface NivelEsperado {
  cantidad: number;
  porcentaje: number;
}

export interface ValoracionEsperada {
  niveles: Record<string, NivelEsperado>;
  total: number;
  refuerzo: number;
  promedio: number | null;
  sinDatos: boolean;
}

/**
 * El curso de la hoja y su valoración esperada en el servidor. Diferencia con el reporte oficial: el contrato exige
 * proyecto y examen para guardar una nota, así que un estudiante con aportes pero sin examen no se puede registrar y
 * el servidor no sabe si va a refuerzo. Su refuerzo se descuenta (RN-02 pide guardar esas notas como «Incompleta»).
 */
export function cursoDeLaHoja(): { ids: string[]; esperado: ValoracionEsperada; refuerzoNoRegistrable: number } {
  const hoja = JSON.parse(readFileSync(VALORACION, 'utf8')) as { casos: { id: string; casos?: string[]; esperado: ValoracionEsperada }[] };
  const curso = hoja.casos.find((c) => c.id === CURSO);
  if (!curso?.casos) {
    throw new Error(`La hoja de valoración no trae el curso ${CURSO}`);
  }
  const notas = JSON.parse(readFileSync(HOJA, 'utf8')) as { casos: { id: string; esperado: { requiereRefuerzo: boolean } }[] };
  const registrables = new Set(casosParaServidor().map((c) => c.id));
  const refuerzoNoRegistrable = notas.casos.filter((c) => curso.casos?.includes(c.id) && !registrables.has(c.id) && c.esperado.requiereRefuerzo).length;
  return { ids: curso.casos, esperado: curso.esperado, refuerzoNoRegistrable };
}

export interface MundoValoracion {
  asignacion: string;
  docente: string;
  /** Matrícula y calificación (si tiene) de cada estudiante de la hoja, en el orden de la hoja. */
  estudiantes: { id: string; matricula: string; calificacion?: Cuerpo }[];
}

function enviar(servidor: Server, metodo: 'get' | 'post' | 'put', ruta: string, token: string, cuerpo?: object): Promise<Response> {
  const peticion = request(servidor)[metodo](ruta).set('Authorization', token);
  return Promise.resolve(cuerpo === undefined ? peticion : peticion.send(cuerpo));
}

/** Curso con sus 3 trimestres, una materia con su docente y los 30 estudiantes de la hoja, con sus notas del trimestre 1. */
export async function construirMundoValoracion(servidor: Server): Promise<MundoValoracion> {
  const crear = async (ruta: string, cuerpo: object, token = ADMIN, metodo: 'post' | 'put' = 'post'): Promise<Cuerpo> => {
    const respuesta = await enviar(servidor, metodo, ruta, token, cuerpo);
    if (![200, 201].includes(respuesta.status)) {
      throw new Error(`No se pudo preparar ${ruta}: HTTP ${respuesta.status} ${respuesta.text.slice(0, 300)}`);
    }
    return respuesta.body as Cuerpo;
  };
  const persona = async (tipo: 'DOCENTE' | 'ESTUDIANTE'): Promise<Cuerpo> =>
    crear('/personas', { id: randomUUID(), tipo, nombres: palabraFicticia(), apellidos: palabraFicticia(), cedula: cedulaFicticia() });

  const anio = await crear('/anios-lectivos', await ANIOS_LECTIVOS.cuerpoValido(crear));
  const año = Number(String(anio.inicio).slice(0, 4));
  for (const [numero, inicio, fin] of [
    [1, `${año}-09-01`, `${año}-11-30`],
    [2, `${año}-12-01`, `${año + 1}-03-31`],
    [3, `${año + 1}-04-01`, String(anio.fin)],
  ] as const) {
    await crear('/periodos', { id: randomUUID(), anioLectivoId: anio.id, numero, inicio, fin });
  }
  const curso = await crear('/cursos', { id: randomUUID(), anioLectivoId: anio.id, nivel: `Nivel ${palabraFicticia()} EGB`, paralelo: 'A' });
  const materia = await crear('/materias', await MATERIAS.cuerpoValido(crear));
  const docente = await persona('DOCENTE');
  const token = `Bearer ${tokenValido(['DOCENTE'], { sub: String(docente.usuarioId) })}`;
  const asignacion = String((await crear('/asignaciones', { docenteId: docente.id, materiaId: materia.id, cursoId: curso.id })).id);

  // Las filas que admite el contrato (con proyecto y examen); las demás quedan matriculadas sin nota
  const registrables = new Map(casosParaServidor().map((c) => [c.id, c]));
  const estudiantes: MundoValoracion['estudiantes'] = [];
  for (const id of cursoDeLaHoja().ids) {
    const estudiante = await persona('ESTUDIANTE');
    const matricula = String((await crear('/matriculas', { estudianteId: estudiante.id, cursoId: curso.id }, SECRETARIA)).id);
    const caso = registrables.get(id);
    const calificacion = caso
      ? await crear('/calificaciones', { asignacionId: asignacion, matriculaId: matricula, trimestre: 1, ...caso.aportes, version: 0 }, token, 'put')
      : undefined;
    estudiantes.push({ id, matricula, calificacion });
  }
  return { asignacion, docente: token, estudiantes };
}

export function verificarValoracion(obtener: ObtenerServidor, mundo: () => MundoValoracion): void {
  const { esperado, refuerzoNoRegistrable } = cursoDeLaHoja();
  const valoracion = (trimestre: number): Promise<Response> =>
    enviar(obtener(), 'get', `/reportes/valoracion-logros?asignacionId=${mundo().asignacion}&trimestre=${trimestre}`, mundo().docente);
  const nivelesSinDatos = (total: number): Record<string, NivelEsperado> => ({
    DOMINAN: { cantidad: 0, porcentaje: 0 },
    ALCANZAN: { cantidad: 0, porcentaje: 0 },
    INICIADO: { cantidad: 0, porcentaje: 0 },
    NO_INICIADO: { cantidad: 0, porcentaje: 0 },
    RETIRADOS_O_SIN_NOTA: { cantidad: total, porcentaje: total ? 100 : 0 },
  });

  describe(`Valoración de logros contra el reporte oficial (RF-24): ${CURSO}`, () => {
    it('cantidad y porcentaje de cada nivel coinciden con el reporte oficial', async () => {
      const respuesta = await valoracion(1);

      expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
      expect(respuesta.body.niveles).toEqual(esperado.niveles);
    });

    it('el total y el promedio de la asignatura coinciden', async () => {
      const respuesta = await valoracion(1);

      expect(respuesta.body).toMatchObject({ total: esperado.total, promedioCurso: esperado.promedio, sinDatos: false });
    });

    it(`el refuerzo académico coincide (sin los ${refuerzoNoRegistrable} que el contrato no deja registrar: aportes sin examen)`, async () => {
      const respuesta = await valoracion(1);

      expect(respuesta.body.conRefuerzo).toBe(esperado.refuerzo - refuerzoNoRegistrable);
    });

    it('aprobados y en riesgo cuadran con los niveles (dominan y alcanzan; iniciado y no iniciado)', async () => {
      const { niveles } = esperado;
      const respuesta = await valoracion(1);

      expect(respuesta.body).toMatchObject({
        aprobados: niveles.DOMINAN.cantidad + niveles.ALCANZAN.cantidad,
        enRiesgo: niveles.INICIADO.cantidad + niveles.NO_INICIADO.cantidad,
      });
    });

    it('un trimestre sin notas da el reporte vacío con aviso (RF-24)', async () => {
      const respuesta = await valoracion(2);

      expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
      expect(respuesta.body).toMatchObject({ niveles: nivelesSinDatos(esperado.total), total: esperado.total, promedioCurso: null, sinDatos: true });
    });

    it('al bajar la nota de un estudiante que domina, el reporte pasa uno de «dominan» a «no iniciado»', async () => {
      const m = mundo();
      const domina = m.estudiantes.find((e) => e.calificacion && Number(e.calificacion.notaFinal) >= 9);
      expect(domina, 'la hoja debe tener al menos un estudiante que domina').toBeDefined();
      const { calificacion, matricula } = domina as Required<(typeof m.estudiantes)[number]>;

      const cambio = await enviar(obtener(), 'put', '/calificaciones', m.docente, {
        asignacionId: m.asignacion,
        matriculaId: matricula,
        trimestre: 1,
        aportesBloque1: [2, 2],
        aportesBloque2: [2, 2],
        refuerzo: null,
        notaProyecto: 2,
        notaExamen: 2,
        version: calificacion.version,
      });
      expect([200, 201], cambio.text.slice(0, 300)).toContain(cambio.status);

      const respuesta = await valoracion(1);
      expect(respuesta.body.niveles.DOMINAN.cantidad).toBe(esperado.niveles.DOMINAN.cantidad - 1);
      expect(respuesta.body.niveles.NO_INICIADO.cantidad).toBe(esperado.niveles.NO_INICIADO.cantidad + 1);
      expect(respuesta.body.total).toBe(esperado.total);
    });
  });
}
