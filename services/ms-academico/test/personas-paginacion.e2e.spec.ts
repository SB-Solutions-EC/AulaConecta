import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { cedulaFicticia, palabraFicticia } from './seguridad/datos-ficticios';
import { tokenValido } from './seguridad/tokens';

// Paginación de GET /personas (`desde` y `limite`, pedida para el listado de personas): sobre ms-academico real y
// PostgreSQL de Testcontainers. Un apellido único aísla a estas personas del resto de la base.

let real: AplicacionReal;
const ADMIN = `Bearer ${tokenValido(['ADMIN'])}`;
const SECRETARIA = `Bearer ${tokenValido(['SECRETARIA'])}`;
const marca = `Pag${randomUUID().replace(/-/g, '').slice(0, 12)}`;
const TOTAL = 5;

const listar = (query: string): request.Test => request(real.servidor()).get(`/personas?tipo=ESTUDIANTE&q=${marca}&${query}`).set('Authorization', ADMIN);

beforeAll(async () => {
  real = await crearAplicacionReal();
  for (let i = 0; i < TOTAL; i++) {
    const respuesta = await request(real.servidor())
      .post('/personas')
      .set('Authorization', SECRETARIA)
      .send({ tipo: 'ESTUDIANTE', nombres: palabraFicticia(), apellidos: marca, cedula: cedulaFicticia() });
    expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(201);
  }
});

afterAll(async () => {
  await real?.cerrar();
});

describe('GET /personas: paginación', () => {
  it('sin parámetros devuelve todas las personas de la búsqueda (el tamaño por defecto es 500)', async () => {
    const respuesta = await listar('');
    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toHaveLength(TOTAL);
  });

  it('las páginas se reparten sin repetir ni saltar a nadie', async () => {
    const paginas = [await listar('limite=2'), await listar('limite=2&desde=2'), await listar('limite=2&desde=4')];
    expect(paginas.map((p) => p.body.length)).toEqual([2, 2, 1]);

    const ids = paginas.flatMap((p) => p.body.map((persona: { id: string }) => persona.id));
    expect(new Set(ids).size).toBe(TOTAL);
    // Lo que se devuelve es el mismo arreglo de antes: no cambia la forma de la respuesta
    expect(Array.isArray(paginas[0].body)).toBe(true);
  });

  it('una posición más allá del final devuelve una página vacía', async () => {
    const respuesta = await listar(`desde=${TOTAL}`);
    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual([]);
  });

  it.each(['limite=0', 'limite=501', 'limite=abc', 'limite=1.5', 'desde=-1', 'desde=abc'])('400 para %s', async (query) => {
    const respuesta = await listar(query);
    expect(respuesta.status).toBe(400);
  });
});
