import { resolve } from 'node:path';
import request from 'supertest';
import { PrismaService } from '../src/base-datos/prisma.service';
import { leerDatosPrueba, sembrar } from '../src/semilla/sembrar';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { tokenValido } from './seguridad/tokens';

// GET /alertas contra ms-academico real y PostgreSQL de Testcontainers, con el escenario de los datos
// de prueba: marta.ficticia (Matemática, 8vo A) y camila.inventado con nota final menor a 7.

const datos = leerDatosPrueba(resolve(__dirname, '../../../infra/datos-prueba/datos.json'));
const cuenta = (nombreUsuario: string): string =>
  [...datos.docentes, ...datos.representantes, ...datos.estudiantes].find((p) => (p as { nombreUsuario?: string }).nombreUsuario === nombreUsuario)!
    .usuarioId;
const como = (roles: string[], usuario: string): string => `Bearer ${tokenValido(roles, { sub: cuenta(usuario) })}`;

let real: AplicacionReal;
const alertas = (token: string): request.Test => request(real.servidor()).get('/alertas').set('Authorization', token);

beforeAll(async () => {
  real = await crearAplicacionReal();
  await sembrar(real.app.get(PrismaService) as never, datos);
});

afterAll(async () => {
  await real?.cerrar();
});

describe('GET /alertas', () => {
  it('la docente ve la alerta de Camila en su materia, con los nombres resueltos', async () => {
    const respuesta = await alertas(como(['DOCENTE'], 'marta.ficticia'));

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual([
      expect.objectContaining({
        estudiante: expect.objectContaining({ nombres: 'Camila' }),
        materia: expect.objectContaining({ nombre: 'Matemática' }),
        curso: expect.objectContaining({ nivel: '8vo EGB', paralelo: 'A' }),
        trimestre: 1,
        cualitativo: 'C-',
      }),
    ]);
    expect(respuesta.body[0].notaFinal).toBeLessThan(7);
  });

  it('Camila ve su propia alerta y su representante también', async () => {
    const estudiante = await alertas(como(['ESTUDIANTE'], 'camila.inventado'));
    const representante = await alertas(como(['REPRESENTANTE'], 'diego.inventado'));

    expect(estudiante.body).toHaveLength(1);
    expect(representante.body).toEqual(estudiante.body);
  });

  it('Ana, que va bien, y la representante de Ana y Bruno no tienen alertas', async () => {
    const respuestas = await Promise.all([alertas(como(['ESTUDIANTE'], 'ana.simulada')), alertas(como(['REPRESENTANTE'], 'carmen.simulada'))]);

    expect(respuestas.map((r) => [r.status, r.body])).toEqual([
      [200, []],
      [200, []],
    ]);
  });

  it('un docente de otra materia no ve la alerta de Camila', async () => {
    const respuesta = await alertas(como(['DOCENTE'], 'jorge.ejemplo'));

    expect(respuesta.body).toEqual([]);
  });

  it('la secretaría no ve notas: 403; sin token: 401', async () => {
    const secretaria = await request(real.servidor()).get('/alertas').set('Authorization', `Bearer ${tokenValido(['SECRETARIA'])}`);
    const anonimo = await request(real.servidor()).get('/alertas');

    expect([secretaria.status, anonimo.status]).toEqual([403, 401]);
  });
});
