import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/base-datos/prisma.service';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { reservarAnios } from './anios-lectivos';
import { cedulaFicticia, palabraFicticia } from './seguridad/datos-ficticios';
import { tokenValido } from './seguridad/tokens';

// Matrícula individual y representaciones (RF-04, RF-29, T1111-M) contra ms-academico real y PostgreSQL
// de Testcontainers. La suite de privacidad (test/seguridad/privacidad.e2e.spec.ts) cubre lo que ve cada rol.

// Años 9700 a 9797: no se cruzan con las demás pruebas que crean años lectivos en la misma base
const anio = reservarAnios()();
const fecha = (texto: string): Date => new Date(`${texto}T00:00:00Z`);

let real: AplicacionReal;
let prisma: PrismaService;
const como = (roles: string[], sub?: string): string => `Bearer ${tokenValido(roles, sub ? { sub } : {})}`;
const SECRETARIA = como(['SECRETARIA']);
const DOCENTE = como(['DOCENTE']);

const post = (ruta: string, cuerpo: object, token = SECRETARIA): request.Test => request(real.servidor()).post(ruta).set('Authorization', token).send(cuerpo);
const get = (ruta: string, token = SECRETARIA): request.Test => request(real.servidor()).get(ruta).set('Authorization', token);
const persona = (tipo: string): object => ({ tipo, nombres: palabraFicticia(), apellidos: palabraFicticia(), cedula: cedulaFicticia() });

interface PersonaCreada {
  id: string;
  usuarioId: string;
}

const crearPersona = async (tipo: string): Promise<PersonaCreada> => {
  const respuesta = await post('/personas', persona(tipo), SECRETARIA);
  expect(respuesta.status).toBe(201);
  return { id: respuesta.body.id, usuarioId: respuesta.body.usuarioId };
};

const cursoA = randomUUID();
const cursoB = randomUUID();

beforeAll(async () => {
  real = await crearAplicacionReal();
  prisma = real.app.get(PrismaService);
  const anioLectivoId = randomUUID();
  await prisma.anioLectivo.create({ data: { id: anioLectivoId, nombre: `${anio}-${anio + 1}`, fechaInicio: fecha(`${anio}-09-01`), fechaFin: fecha(`${anio + 1}-07-01`) } });
  await prisma.curso.createMany({
    data: [
      { id: cursoA, anioLectivoId, nivel: '8vo EGB', paralelo: 'A' },
      { id: cursoB, anioLectivoId, nivel: '8vo EGB', paralelo: 'B' },
    ],
  });
});

afterAll(async () => {
  await real?.cerrar();
});

describe('POST /representaciones', () => {
  it('la secretaría vincula a un representante con un estudiante', async () => {
    const estudiante = await crearPersona('ESTUDIANTE');
    const representante = await crearPersona('REPRESENTANTE');
    const respuesta = await post('/representaciones', { estudianteId: estudiante.id, representanteId: representante.id, parentesco: 'Madre' });

    expect(respuesta.status).toBe(201);
    expect(respuesta.body).toMatchObject({ estudianteId: estudiante.id, representanteId: representante.id, parentesco: 'Madre' });
  });

  it('409 si la misma representación ya existe', async () => {
    const estudiante = await crearPersona('ESTUDIANTE');
    const representante = await crearPersona('REPRESENTANTE');
    await post('/representaciones', { estudianteId: estudiante.id, representanteId: representante.id, parentesco: 'Padre' });
    const repetida = await post('/representaciones', { estudianteId: estudiante.id, representanteId: representante.id, parentesco: 'Padre' });

    expect(repetida.status).toBe(409);
    expect(repetida.body.codigo).toBe('CONFLICTO');
  });

  it('400 si el representante es en realidad un estudiante', async () => {
    const estudiante = await crearPersona('ESTUDIANTE');
    const otroEstudiante = await crearPersona('ESTUDIANTE');
    const respuesta = await post('/representaciones', { estudianteId: estudiante.id, representanteId: otroEstudiante.id, parentesco: 'Hermano' });

    expect(respuesta.status).toBe(400);
    expect(respuesta.body.codigo).toBe('DATOS_INVALIDOS');
  });

  it('403 si un docente intenta vincular', async () => {
    const estudiante = await crearPersona('ESTUDIANTE');
    const representante = await crearPersona('REPRESENTANTE');
    const respuesta = await post('/representaciones', { estudianteId: estudiante.id, representanteId: representante.id, parentesco: 'Tía' }, DOCENTE);

    expect(respuesta.status).toBe(403);
  });
});

describe('POST /matriculas', () => {
  it('la secretaría matricula al estudiante y el servidor genera el código visible', async () => {
    const estudiante = await crearPersona('ESTUDIANTE');
    const respuesta = await post('/matriculas', { estudianteId: estudiante.id, cursoId: cursoA });

    expect(respuesta.status).toBe(201);
    expect(respuesta.body).toMatchObject({ estudianteId: estudiante.id, cursoId: cursoA, estado: 'ACTIVA' });
    expect(respuesta.body.codigoMatricula).toMatch(new RegExp(`^AC-${anio}-\\d{4}$`));
    expect(respuesta.body.fechaMatricula).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('los códigos del mismo año lectivo son consecutivos', async () => {
    const primero = await crearPersona('ESTUDIANTE');
    const segundo = await crearPersona('ESTUDIANTE');
    const a = await post('/matriculas', { estudianteId: primero.id, cursoId: cursoB });
    const b = await post('/matriculas', { estudianteId: segundo.id, cursoId: cursoB });

    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(Number(b.body.codigoMatricula.slice(-4))).toBe(Number(a.body.codigoMatricula.slice(-4)) + 1);
  });

  it('409 si el estudiante ya está matriculado en ese curso', async () => {
    const estudiante = await crearPersona('ESTUDIANTE');
    await post('/matriculas', { estudianteId: estudiante.id, cursoId: cursoA });
    const repetida = await post('/matriculas', { estudianteId: estudiante.id, cursoId: cursoA });

    expect(repetida.status).toBe(409);
  });

  it('400 si la persona no es un estudiante', async () => {
    const representante = await crearPersona('REPRESENTANTE');
    const respuesta = await post('/matriculas', { estudianteId: representante.id, cursoId: cursoA });

    expect(respuesta.status).toBe(400);
    expect(respuesta.body.codigo).toBe('DATOS_INVALIDOS');
  });

  it('400 si el curso no existe', async () => {
    const estudiante = await crearPersona('ESTUDIANTE');
    const respuesta = await post('/matriculas', { estudianteId: estudiante.id, cursoId: randomUUID() });

    expect(respuesta.status).toBe(400);
  });

  it('403 si un estudiante intenta matricularse', async () => {
    const estudiante = await crearPersona('ESTUDIANTE');
    const respuesta = await post('/matriculas', { estudianteId: estudiante.id, cursoId: cursoA }, como(['ESTUDIANTE'], estudiante.usuarioId));

    expect(respuesta.status).toBe(403);
  });
});

describe('GET /matriculas según el círculo del token', () => {
  it('la secretaría lista la nómina de un curso', async () => {
    const estudiante = await crearPersona('ESTUDIANTE');
    await post('/matriculas', { estudianteId: estudiante.id, cursoId: cursoB });
    const respuesta = await get(`/matriculas?cursoId=${cursoB}`);

    expect(respuesta.status).toBe(200);
    expect((respuesta.body as { estudianteId: string }[]).map((m) => m.estudianteId)).toContain(estudiante.id);
  });

  it('el estudiante ve solo su propia matrícula y 403 al pedir la de otro', async () => {
    const yo = await crearPersona('ESTUDIANTE');
    const otro = await crearPersona('ESTUDIANTE');
    await post('/matriculas', { estudianteId: yo.id, cursoId: cursoA });
    await post('/matriculas', { estudianteId: otro.id, cursoId: cursoA });
    const token = como(['ESTUDIANTE'], yo.usuarioId);

    const propia = await get('/matriculas', token);
    expect(propia.status).toBe(200);
    expect((propia.body as { estudianteId: string }[]).every((m) => m.estudianteId === yo.id)).toBe(true);

    const ajena = await get(`/matriculas?estudianteId=${otro.id}`, token);
    expect(ajena.status).toBe(403);
  });

  it('el representante solo consulta matrículas de sus representados, no de otros ni de otro representante', async () => {
    const hijo = await crearPersona('ESTUDIANTE');
    const ajeno = await crearPersona('ESTUDIANTE');
    const representadoAjeno = await crearPersona('ESTUDIANTE');
    const representante = await crearPersona('REPRESENTANTE');
    const otroRepresentante = await crearPersona('REPRESENTANTE');
    await post(
      '/representaciones',
      { estudianteId: hijo.id, representanteId: representante.id, parentesco: 'Padre' },
    );
    await post(
      '/representaciones',
      { estudianteId: representadoAjeno.id, representanteId: otroRepresentante.id, parentesco: 'Madre' },
    );
    await post('/matriculas', { estudianteId: hijo.id, cursoId: cursoA });
    await post('/matriculas', { estudianteId: ajeno.id, cursoId: cursoA });
    await post('/matriculas', { estudianteId: representadoAjeno.id, cursoId: cursoA });
    const token = como(['REPRESENTANTE'], representante.usuarioId);

    const respuesta = await get('/matriculas', token);
    expect(respuesta.status).toBe(200);
    const ids = (respuesta.body as { estudianteId: string }[]).map((m) => m.estudianteId);
    expect(ids).toContain(hijo.id);
    expect(ids).not.toContain(ajeno.id);
    expect(ids).not.toContain(representadoAjeno.id);

    expect((await get(`/matriculas?estudianteId=${hijo.id}`, token)).status).toBe(200);
    expect((await get(`/matriculas?estudianteId=${ajeno.id}`, token)).status).toBe(403);
    expect(
      (await get(`/matriculas?estudianteId=${representadoAjeno.id}`, token)).status,
    ).toBe(403);
  });
});

describe('GET /personas según el círculo del token', () => {
  it('el representante ve a su representado y no a un estudiante ajeno', async () => {
    const hijo = await crearPersona('ESTUDIANTE');
    const ajeno = await crearPersona('ESTUDIANTE');
    const representante = await crearPersona('REPRESENTANTE');
    await post('/representaciones', { estudianteId: hijo.id, representanteId: representante.id, parentesco: 'Madre' });
    const respuesta = await get('/personas', como(['REPRESENTANTE'], representante.usuarioId));

    expect(respuesta.status).toBe(200);
    const ids = (respuesta.body as { id: string }[]).map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([hijo.id, representante.id]));
    expect(ids).not.toContain(ajeno.id);
  });
});
