import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { cedulaFicticia, palabraFicticia } from './seguridad/datos-ficticios';
import { tokenValido } from './seguridad/tokens';

// GET /personas/{id}, PATCH y DELETE (baja lógica) contra ms-academico real y PostgreSQL de Testcontainers.

let real: AplicacionReal;
const como = (roles: string[], sub?: string): string => `Bearer ${tokenValido(roles, sub ? { sub } : {})}`;
const ADMIN = como(['ADMIN']);
const SECRETARIA = como(['SECRETARIA']);

const llamar = (metodo: 'get' | 'patch' | 'delete' | 'post', ruta: string, token = ADMIN, cuerpo?: object): request.Test => {
  const peticion = request(real.servidor())[metodo](ruta).set('Authorization', token);
  return cuerpo ? peticion.send(cuerpo) : peticion;
};

async function registrar(tipo: string, cambios: object = {}): Promise<{ id: string; usuarioId: string; version: number; nombres: string; cedula: string }> {
  const cedula = cedulaFicticia();
  const respuesta = await llamar('post', '/personas', ADMIN, { tipo, nombres: palabraFicticia(), apellidos: palabraFicticia(), cedula, ...cambios });
  expect(respuesta.status).toBe(201);
  return { ...respuesta.body, cedula };
}

beforeAll(async () => {
  real = await crearAplicacionReal();
});

afterAll(async () => {
  await real?.cerrar();
});

describe('GET /personas/{id}', () => {
  it('el personal obtiene una persona sin la cédula', async () => {
    const persona = await registrar('DOCENTE', { area: 'Matemática' });
    const respuesta = await llamar('get', `/personas/${persona.id}`, SECRETARIA);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toMatchObject({ id: persona.id, tipo: 'DOCENTE', area: 'Matemática' });
    expect(respuesta.text).not.toContain(persona.cedula);
  });

  it('el estudiante se obtiene a sí mismo, pero un compañero da el mismo 404 que alguien inexistente', async () => {
    const yo = await registrar('ESTUDIANTE');
    const companero = await registrar('ESTUDIANTE');
    const token = como(['ESTUDIANTE'], yo.usuarioId);

    const propio = await llamar('get', `/personas/${yo.id}`, token);
    const ajeno = await llamar('get', `/personas/${companero.id}`, token);
    const inventado = await llamar('get', `/personas/${randomUUID()}`, token);

    expect(propio.status).toBe(200);
    expect([ajeno.status, inventado.status]).toEqual([404, 404]);
    expect(ajeno.body.mensaje).toBe(inventado.body.mensaje);
  });

  it('400 si el id no es un UUID y 403 para el docente', async () => {
    const respuestas = await Promise.all([llamar('get', "/personas/' OR 1=1"), llamar('get', `/personas/${randomUUID()}`, como(['DOCENTE']))]);

    expect(respuestas.map((r) => r.status)).toEqual([400, 403]);
  });
});

describe('PATCH /personas/{id}', () => {
  it('la secretaría corrige el nombre con la versión vigente y la versión sube', async () => {
    const persona = await registrar('ESTUDIANTE');
    const nuevo = palabraFicticia();

    const respuesta = await llamar('patch', `/personas/${persona.id}`, SECRETARIA, { nombres: nuevo, version: persona.version });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toMatchObject({ nombres: nuevo, version: persona.version + 1 });
  });

  it('409 si se edita sobre una versión vieja', async () => {
    const persona = await registrar('ESTUDIANTE');
    await llamar('patch', `/personas/${persona.id}`, SECRETARIA, { nombres: palabraFicticia(), version: persona.version });

    const respuesta = await llamar('patch', `/personas/${persona.id}`, SECRETARIA, { apellidos: palabraFicticia(), version: persona.version });

    expect(respuesta.status).toBe(409);
  });

  it.each([
    ['sin cambios', {}],
    ['la cédula (no se cambia aquí)', { cedula: cedulaFicticia() }],
    ['el tipo (no se cambia aquí)', { tipo: 'DOCENTE' }],
    ['un nombre con código', { nombres: '<img src=x onerror=alert(1)>' }],
    ['área para un estudiante', { area: 'Lengua' }],
  ])('400 con %s', async (_caso, cambios) => {
    const persona = await registrar('ESTUDIANTE');
    const respuesta = await llamar('patch', `/personas/${persona.id}`, ADMIN, { version: persona.version, ...cambios });

    expect(respuesta.status).toBe(400);
  });

  it('el estudiante no se edita a sí mismo y una persona inexistente da 404', async () => {
    const persona = await registrar('ESTUDIANTE');
    const propio = await llamar('patch', `/personas/${persona.id}`, como(['ESTUDIANTE'], persona.usuarioId), { nombres: palabraFicticia(), version: 1 });
    const inventada = await llamar('patch', `/personas/${randomUUID()}`, ADMIN, { nombres: palabraFicticia(), version: 1 });

    expect([propio.status, inventada.status]).toEqual([403, 404]);
  });
});

describe('DELETE /personas/{id}', () => {
  it('el administrador da de baja: deja de listarse y de obtenerse, y una segunda baja da 404', async () => {
    const persona = await registrar('REPRESENTANTE');

    const baja = await llamar('delete', `/personas/${persona.id}`);
    const despues = await llamar('get', `/personas/${persona.id}`);
    const listado = await llamar('get', `/personas?q=${persona.nombres}`);
    const otraVez = await llamar('delete', `/personas/${persona.id}`);

    expect(baja.status).toBe(204);
    expect(despues.status).toBe(404);
    expect(listado.body.map((p: { id: string }) => p.id)).not.toContain(persona.id);
    expect(otraVez.status).toBe(404);
  });

  it('solo el administrador da de baja', async () => {
    const persona = await registrar('ESTUDIANTE');
    const respuesta = await llamar('delete', `/personas/${persona.id}`, SECRETARIA);

    expect(respuesta.status).toBe(403);
  });
});
