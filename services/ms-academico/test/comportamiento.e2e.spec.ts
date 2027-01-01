import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/base-datos/prisma.service';
import { calcularComportamiento } from '../src/generado/calculo-notas';
import { reservarAnios } from './anios-lectivos';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { tokenValido } from './seguridad/tokens';

// Comportamiento de 9 indicadores (T1124-M) contra ms-academico real y PostgreSQL de Testcontainers.
// El servidor calcula la nota y el cualitativo; solo el docente que dicta en el curso registra.

// Año propio de este archivo: ningún otro archivo de prueba lo usa (test/anios-lectivos.ts)
const anio = reservarAnios()();
const sufijo = (): string => randomUUID().replace(/-/g, '').slice(0, 8);
const fecha = (texto: string): Date => new Date(`${texto}T00:00:00Z`);

const CLAVES = ['cog1', 'cog2', 'cog3', 'cog4', 'soc1', 'soc2', 'soc3', 'soc4', 'soc5'] as const;
const todos = (escala: string): Record<string, string> => Object.fromEntries(CLAVES.map((clave) => [clave, escala]));

let real: AplicacionReal;
let prisma: PrismaService;
const ids = {
  docente: randomUUID(),
  otroDocente: randomUUID(),
  estudiante: randomUUID(),
  otroEstudiante: randomUUID(),
  asignacion: randomUUID(),
  matricula: randomUUID(),
  matriculaOtroCurso: randomUUID(),
};
const cuentas = { docente: randomUUID(), otroDocente: randomUUID(), estudiante: randomUUID(), otroEstudiante: randomUUID() };

const como = (roles: string[], sub?: string): string => `Bearer ${tokenValido(roles, sub ? { sub } : {})}`;
const docente = (): string => como(['DOCENTE'], cuentas.docente);

const cuerpo = (cambios: Record<string, unknown> = {}): Record<string, unknown> => ({
  matriculaId: ids.matricula,
  trimestre: 1,
  indicadores: todos('FRECUENTEMENTE'),
  version: 0,
  ...cambios,
});

const guardar = (datos: Record<string, unknown>, token = docente()): request.Test =>
  request(real.servidor()).put('/comportamientos').set('Authorization', token).send(datos);
const listar = (token: string, consulta = ''): request.Test =>
  request(real.servidor()).get(`/comportamientos${consulta}`).set('Authorization', token);

async function persona(id: string, usuarioId: string, tipo: 'DOCENTE' | 'ESTUDIANTE'): Promise<void> {
  await prisma.persona.create({ data: { id, usuarioId, tipo, cedula: `98${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, nombres: 'Prueba', apellidos: 'Ficticia' } });
}

beforeAll(async () => {
  real = await crearAplicacionReal();
  prisma = real.app.get(PrismaService);

  const anioLectivoId = randomUUID();
  await prisma.anioLectivo.create({ data: { id: anioLectivoId, nombre: `${anio}-${anio + 1}`, fechaInicio: fecha(`${anio}-09-01`), fechaFin: fecha(`${anio + 1}-07-01`) } });
  for (const [numero, cerrado] of [[1, false], [2, false], [3, true]] as const) {
    await prisma.periodo.create({
      data: { id: randomUUID(), anioLectivoId, numero, cerrado, fechaInicio: fecha(`${anio + (numero > 1 ? 1 : 0)}-0${numero}-01`), fechaFin: fecha(`${anio + (numero > 1 ? 1 : 0)}-0${numero}-28`) },
    });
  }
  const curso = randomUUID();
  const otroCurso = randomUUID();
  await prisma.curso.createMany({ data: [{ id: curso, anioLectivoId, nivel: '8vo EGB', paralelo: 'A' }, { id: otroCurso, anioLectivoId, nivel: '8vo EGB', paralelo: 'B' }] });
  const materia = randomUUID();
  await prisma.materia.create({ data: { id: materia, codigo: `C${sufijo()}`.toUpperCase(), nombre: 'Lengua' } });

  await persona(ids.docente, cuentas.docente, 'DOCENTE');
  await persona(ids.otroDocente, cuentas.otroDocente, 'DOCENTE');
  await persona(ids.estudiante, cuentas.estudiante, 'ESTUDIANTE');
  await persona(ids.otroEstudiante, cuentas.otroEstudiante, 'ESTUDIANTE');
  await prisma.asignacion.create({ data: { id: ids.asignacion, docenteId: ids.docente, materiaId: materia, cursoId: curso } });
  await prisma.matricula.create({ data: { id: ids.matricula, estudianteId: ids.estudiante, cursoId: curso, codigoMatricula: `C-${sufijo()}` } });
  await prisma.matricula.create({ data: { id: ids.matriculaOtroCurso, estudianteId: ids.otroEstudiante, cursoId: otroCurso, codigoMatricula: `C-${sufijo()}` } });
});

afterAll(async () => {
  await real?.cerrar();
});

describe('PUT /comportamientos', () => {
  it('el docente que dicta en el curso registra y el servidor calcula nota y cualitativo', async () => {
    const respuesta = await guardar(cuerpo()).expect(200);
    const esperado = calcularComportamiento(todos('FRECUENTEMENTE') as never);

    expect(respuesta.body).toMatchObject({ matriculaId: ids.matricula, trimestre: 1, nota: 7.5, cualitativo: 'B-', version: 1 });
    expect(respuesta.body.nota).toBe(esperado.nota);
    expect(respuesta.body.descripcion).toBe(esperado.descripcion);
  });

  it('al actualizar con la versión vigente recalcula y sube la versión', async () => {
    const respuesta = await guardar(cuerpo({ indicadores: todos('OCASIONALMENTE'), version: 1 })).expect(200);
    expect(respuesta.body).toMatchObject({ nota: 5, cualitativo: 'C-', version: 2 });
  });

  it('con una versión anterior responde 409 CONFLICTO_VERSION y no cambia nada', async () => {
    const respuesta = await guardar(cuerpo({ indicadores: todos('SIEMPRE'), version: 1 })).expect(409);
    expect(JSON.stringify(respuesta.body)).toContain('CONFLICTO');
    const listado = await listar(docente(), `?matriculaId=${ids.matricula}&trimestre=1`).expect(200);
    expect(listado.body[0]).toMatchObject({ nota: 5, version: 2 });
  });

  it('una evaluación incompleta o con una escala inválida se rechaza', async () => {
    const { cog1, ...sinCog1 } = todos('SIEMPRE');
    expect(cog1).toBe('SIEMPRE');
    await guardar(cuerpo({ indicadores: sinCog1, version: 2 })).expect(400);
    await guardar(cuerpo({ indicadores: { ...todos('SIEMPRE'), cog1: 'MUY_BIEN' }, version: 2 })).expect(400);
    await guardar(cuerpo({ indicadores: { ...todos('SIEMPRE'), extra: 'SIEMPRE' }, version: 2 })).expect(400);
  });

  it('un docente que no dicta en el curso recibe 403', async () => {
    await guardar(cuerpo(), como(['DOCENTE'], cuentas.otroDocente)).expect(403);
  });

  it('el estudiante y la secretaría no pueden registrar', async () => {
    await guardar(cuerpo(), como(['ESTUDIANTE'], cuentas.estudiante)).expect(403);
    await guardar(cuerpo(), como(['SECRETARIA'])).expect(403);
  });

  it('un trimestre cerrado no se puede cambiar', async () => {
    const respuesta = await guardar(cuerpo({ trimestre: 3 })).expect(409);
    expect(respuesta.body.code ?? respuesta.body.codigo ?? JSON.stringify(respuesta.body)).toContain('TRIMESTRE_CERRADO');
  });
});

describe('GET /comportamientos', () => {
  it('el docente ve solo a los estudiantes de sus cursos', async () => {
    const respuesta = await listar(docente()).expect(200);
    expect(respuesta.body.every((c: { matriculaId: string }) => c.matriculaId === ids.matricula)).toBe(true);
    expect(respuesta.body.length).toBeGreaterThan(0);
  });

  it('el estudiante ve lo suyo y no lo de otro estudiante', async () => {
    const propio = await listar(como(['ESTUDIANTE'], cuentas.estudiante), `?matriculaId=${ids.matricula}`).expect(200);
    expect(propio.body.length).toBeGreaterThan(0);
    const ajeno = await listar(como(['ESTUDIANTE'], cuentas.estudiante), `?matriculaId=${ids.matriculaOtroCurso}`).expect(200);
    expect(ajeno.body).toEqual([]);
  });

  it('la secretaría no puede listar', async () => {
    await listar(como(['SECRETARIA'])).expect(403);
  });

  it('rechaza un trimestre fuera de 1 a 3', async () => {
    await listar(docente(), '?trimestre=4').expect(400);
  });
});
