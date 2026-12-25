import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/base-datos/prisma.service';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { cedulaFicticia, palabraFicticia } from './seguridad/datos-ficticios';
import { tokenValido } from './seguridad/tokens';

// Tareas (T1119-M, RF-19) contra ms-academico real y PostgreSQL de Testcontainers. El escenario se arma
// por la API (personas, matrículas, representaciones, asignaciones); el año lectivo, con Prisma y un
// nombre único, para no chocar con los años que crean las demás pruebas en la misma base.

let real: AplicacionReal;
let prisma: PrismaService;
const como = (roles: string[], sub?: string): string => `Bearer ${tokenValido(roles, sub ? { sub } : {})}`;
const ADMIN = como(['ADMIN']);
const fecha = (texto: string): Date => new Date(`${texto}T00:00:00Z`);
const sufijo = (): string => randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();

const post = (ruta: string, cuerpo: object, token = ADMIN): request.Test => request(real.servidor()).post(ruta).set('Authorization', token).send(cuerpo);
const get = (ruta: string, token: string): request.Test => request(real.servidor()).get(ruta).set('Authorization', token);

interface Actor {
  id: string;
  token: string;
}

const m = {
  cursoA: randomUUID(),
  cursoB: randomUUID(),
  trimestre1: randomUUID(),
  trimestre2: randomUUID(),
  trimestreOtroAnio: randomUUID(),
  asignacion: '',
  asignacionOtroDocente: '',
} as Record<string, string>;
const actores = {} as Record<'docente' | 'otroDocente' | 'estudiante' | 'representante' | 'estudianteOtroCurso', Actor>;

async function registrar(tipo: string, rol: string): Promise<Actor> {
  const respuesta = await post('/personas', { tipo, nombres: palabraFicticia(), apellidos: palabraFicticia(), cedula: cedulaFicticia() });
  expect(respuesta.status).toBe(201);
  return { id: respuesta.body.id, token: como([rol], respuesta.body.usuarioId) };
}

const tarea = (cambios: object = {}): object => ({
  asignacionId: m.asignacion,
  periodoId: m.trimestre1,
  tipo: 'TAREA',
  bloque: 1,
  titulo: 'Ejercicios de fracciones',
  descripcion: 'Resolver del 1 al 10.\nTraer el cuaderno.',
  fechaEntrega: '2030-10-15',
  enlaceRecurso: 'https://ejemplo.test/fracciones',
  ...cambios,
});

beforeAll(async () => {
  real = await crearAplicacionReal();
  prisma = real.app.get(PrismaService);

  // Año lectivo 2030-2031 con nombre único (los trimestres dan las fechas válidas de entrega)
  const anio = randomUUID();
  const otroAnio = randomUUID();
  await prisma.anioLectivo.createMany({
    data: [
      { id: anio, nombre: `TAR-${sufijo()}`, fechaInicio: fecha('2030-09-01'), fechaFin: fecha('2031-07-01') },
      { id: otroAnio, nombre: `TAR-${sufijo()}`, fechaInicio: fecha('2031-09-01'), fechaFin: fecha('2032-07-01') },
    ],
  });
  await prisma.periodo.createMany({
    data: [
      { id: m.trimestre1, anioLectivoId: anio, numero: 1, fechaInicio: fecha('2030-09-01'), fechaFin: fecha('2030-11-30') },
      { id: m.trimestre2, anioLectivoId: anio, numero: 2, fechaInicio: fecha('2030-12-01'), fechaFin: fecha('2031-03-15') },
      { id: m.trimestreOtroAnio, anioLectivoId: otroAnio, numero: 1, fechaInicio: fecha('2031-09-01'), fechaFin: fecha('2031-11-30') },
    ],
  });
  await prisma.curso.createMany({
    data: [
      { id: m.cursoA, anioLectivoId: anio, nivel: '8vo EGB', paralelo: 'A' },
      { id: m.cursoB, anioLectivoId: anio, nivel: '8vo EGB', paralelo: 'B' },
    ],
  });
  const materias = [randomUUID(), randomUUID()];
  await prisma.materia.createMany({ data: materias.map((id) => ({ id, codigo: `T${sufijo()}`, nombre: palabraFicticia() })) });

  actores.docente = await registrar('DOCENTE', 'DOCENTE');
  actores.otroDocente = await registrar('DOCENTE', 'DOCENTE');
  actores.estudiante = await registrar('ESTUDIANTE', 'ESTUDIANTE');
  actores.representante = await registrar('REPRESENTANTE', 'REPRESENTANTE');
  actores.estudianteOtroCurso = await registrar('ESTUDIANTE', 'ESTUDIANTE');

  expect((await post('/matriculas', { estudianteId: actores.estudiante.id, cursoId: m.cursoA })).status).toBe(201);
  expect((await post('/matriculas', { estudianteId: actores.estudianteOtroCurso.id, cursoId: m.cursoB })).status).toBe(201);
  expect((await post('/representaciones', { estudianteId: actores.estudiante.id, representanteId: actores.representante.id, parentesco: 'Madre' })).status).toBe(201);
  m.asignacion = (await post('/asignaciones', { docenteId: actores.docente.id, materiaId: materias[0], cursoId: m.cursoA })).body.id;
  m.asignacionOtroDocente = (await post('/asignaciones', { docenteId: actores.otroDocente.id, materiaId: materias[1], cursoId: m.cursoA })).body.id;
});

afterAll(async () => {
  await real?.cerrar();
});

describe('POST /tareas', () => {
  it('el docente de la asignación crea una tarea con todos sus datos', async () => {
    const respuesta = await post('/tareas', tarea(), actores.docente.token);

    expect(respuesta.status).toBe(201);
    expect(respuesta.body).toMatchObject({
      asignacionId: m.asignacion,
      periodoId: m.trimestre1,
      tipo: 'TAREA',
      bloque: 1,
      fechaEntrega: '2030-10-15',
      enlaceRecurso: 'https://ejemplo.test/fracciones',
      version: 1,
    });
  });

  it('guarda el texto literal: ni lo transforma ni lo "limpia" (la PWA lo muestra como texto)', async () => {
    const titulo = '<b>Tarea</b> & "repaso" de \'fracciones\'';
    const respuesta = await post('/tareas', tarea({ titulo, bloque: null, enlaceRecurso: null }), actores.docente.token);

    expect(respuesta.status).toBe(201);
    expect([respuesta.body.titulo, respuesta.body.bloque, respuesta.body.enlaceRecurso]).toEqual([titulo, null, null]);
  });

  it('otro docente y una asignación inventada reciben el mismo 403', async () => {
    const ajena = await post('/tareas', tarea(), actores.otroDocente.token);
    const inventada = await post('/tareas', tarea({ asignacionId: randomUUID() }), actores.docente.token);

    expect([ajena.status, inventada.status]).toEqual([403, 403]);
    expect([inventada.body.codigo, inventada.body.mensaje]).toEqual([ajena.body.codigo, ajena.body.mensaje]);
  });

  it.each([['ADMIN'], ['SECRETARIA'], ['ESTUDIANTE'], ['REPRESENTANTE']])('el rol %s no crea tareas', async (rol) => {
    const respuesta = await post('/tareas', tarea(), como([rol]));

    expect(respuesta.status).toBe(403);
  });

  it('400 si el trimestre es de otro año lectivo', async () => {
    const respuesta = await post('/tareas', tarea({ periodoId: m.trimestreOtroAnio, fechaEntrega: '2031-10-01' }), actores.docente.token);

    expect(respuesta.status).toBe(400);
  });

  it('400 FUERA_DEL_TRIMESTRE si la fecha de entrega no cae dentro del trimestre', async () => {
    const respuesta = await post('/tareas', tarea({ periodoId: m.trimestre2, fechaEntrega: '2030-10-15' }), actores.docente.token);

    expect(respuesta.status).toBe(400);
    expect(respuesta.body.codigo).toBe('FUERA_DEL_TRIMESTRE');
  });

  it('409 si el id ya existe', async () => {
    const id = randomUUID();
    expect((await post('/tareas', tarea({ id }), actores.docente.token)).status).toBe(201);

    const repetida = await post('/tareas', tarea({ id }), actores.docente.token);

    expect(repetida.status).toBe(409);
  });

  it.each([
    ['un tipo que no existe', { tipo: 'EXAMEN' }],
    ['bloque 3', { bloque: 3 }],
    ['un enlace javascript:', { enlaceRecurso: 'javascript:alert(1)' }],
    ['un título de 1 carácter', { titulo: 'x' }],
    ['una fecha que no existe', { fechaEntrega: '2030-02-30' }],
    ['un campo que el contrato no define', { notaMaxima: 10 }],
    ['sin trimestre', { periodoId: undefined }],
  ])('400 con %s', async (_caso, cambios) => {
    const respuesta = await post('/tareas', tarea(cambios), actores.docente.token);

    expect(respuesta.status).toBe(400);
  });
});

describe('GET /tareas', () => {
  beforeAll(async () => {
    await post('/tareas', tarea({ titulo: 'Proyecto final', tipo: 'PROYECTO', bloque: null, fechaEntrega: '2030-11-20' }), actores.docente.token);
    await post('/tareas', tarea({ titulo: 'Prueba corta', tipo: 'PRUEBA', fechaEntrega: '2030-09-10' }), actores.docente.token);
  });

  it('el docente ve las tareas de su asignación ordenadas por fecha de entrega', async () => {
    const respuesta = await get(`/tareas?asignacionId=${m.asignacion}`, actores.docente.token);
    const fechas = respuesta.body.map((t: { fechaEntrega: string }) => t.fechaEntrega);

    expect(respuesta.status).toBe(200);
    expect(fechas).toEqual([...fechas].sort());
    expect(respuesta.body.every((t: { asignacionId: string }) => t.asignacionId === m.asignacion)).toBe(true);
  });

  it('el estudiante del curso y su representante también las ven', async () => {
    const estudiante = await get(`/tareas?asignacionId=${m.asignacion}`, actores.estudiante.token);
    const representante = await get(`/tareas?asignacionId=${m.asignacion}`, actores.representante.token);

    expect([estudiante.status, representante.status]).toEqual([200, 200]);
    expect(estudiante.body.length).toBeGreaterThan(0);
    expect(representante.body).toEqual(estudiante.body);
  });

  it('403 para un estudiante de otro curso, el docente de otra materia y una asignación inventada', async () => {
    const respuestas = await Promise.all([
      get(`/tareas?asignacionId=${m.asignacion}`, actores.estudianteOtroCurso.token),
      get(`/tareas?asignacionId=${m.asignacion}`, actores.otroDocente.token),
      get(`/tareas?asignacionId=${randomUUID()}`, actores.docente.token),
    ]);

    expect(respuestas.map((r) => r.status)).toEqual([403, 403, 403]);
  });

  it('la secretaría y el administrador no consultan el calendario de tareas', async () => {
    const respuestas = await Promise.all([get(`/tareas?asignacionId=${m.asignacion}`, como(['SECRETARIA'])), get(`/tareas?asignacionId=${m.asignacion}`, ADMIN)]);

    expect(respuestas.map((r) => r.status)).toEqual([403, 403]);
  });

  it('400 sin asignacionId o con uno que no es UUID', async () => {
    const respuestas = await Promise.all([get('/tareas', actores.docente.token), get("/tareas?asignacionId=' OR 1=1", actores.docente.token)]);

    expect(respuestas.map((r) => r.status)).toEqual([400, 400]);
  });

  it('una asignación sin tareas devuelve una lista vacía a su docente', async () => {
    const respuesta = await get(`/tareas?asignacionId=${m.asignacionOtroDocente}`, actores.otroDocente.token);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual([]);
  });
});
