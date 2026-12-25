import { resolve } from 'node:path';
import request from 'supertest';
import { PrismaService } from '../src/base-datos/prisma.service';
import { leerDatosPrueba, sembrar } from '../src/semilla/sembrar';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { tokenValido } from './seguridad/tokens';

// Nota de tareas (T1120-M, RF-20) con el escenario de los datos de prueba: marta.ficticia califica una
// tarea de Matemática y la nota le llega a Camila y a su representante por GET /notas-tareas (el aviso de
// "nueva nota" de la PWA). La autorización completa de /tareas/{id}/entregas la cubre la suite de seguridad.

const datos = leerDatosPrueba(resolve(__dirname, '../../../infra/datos-prueba/datos.json'));
const personas = [...datos.docentes, ...datos.representantes, ...datos.estudiantes] as { nombreUsuario?: string; usuarioId: string }[];
const como = (roles: string[], usuario: string): string => `Bearer ${tokenValido(roles, { sub: personas.find((p) => p.nombreUsuario === usuario)!.usuarioId })}`;
const estudiante = (usuario: string) => datos.estudiantes.find((e) => (e as { nombreUsuario?: string }).nombreUsuario === usuario)!;

const MARTA = (): string => como(['DOCENTE'], 'marta.ficticia');
const tarea = datos.escenario!.tareas[0];

let real: AplicacionReal;
const servidor = () => real.servidor();
const calificar = (cuerpo: object, token = MARTA()): request.Test =>
  request(servidor()).put(`/tareas/${tarea.id}/entregas`).set('Authorization', token).send(cuerpo);
const notas = (token: string): request.Test => request(servidor()).get('/notas-tareas').set('Authorization', token);

beforeAll(async () => {
  real = await crearAplicacionReal();
  await sembrar(real.app.get(PrismaService) as never, datos);
});

afterAll(async () => {
  await real?.cerrar();
});

describe('Calificar una tarea y avisar al estudiante y a su representante', () => {
  it('la docente califica a Camila y luego corrige la nota con la versión vigente', async () => {
    const primera = await calificar({ matriculaId: estudiante('camila.inventado').matriculaId, nota: 6.5, retroalimentacion: 'Faltó el ejercicio 12.', version: 0 });
    expect(primera.status, primera.text).toBe(200);
    expect(primera.body).toMatchObject({ tareaId: tarea.id, nota: 6.5, retroalimentacion: 'Faltó el ejercicio 12.', version: 1 });

    const corregida = await calificar({ matriculaId: estudiante('camila.inventado').matriculaId, nota: 7.25, retroalimentacion: 'Corregido tras revisar.', version: 1 });
    expect(corregida.status, corregida.text).toBe(200);
    expect(corregida.body).toMatchObject({ nota: 7.25, version: 2 });
  });

  it('Camila ve su nota con la tarea y la materia, y su representante también', async () => {
    const deCamila = await notas(como(['ESTUDIANTE'], 'camila.inventado'));
    const deDiego = await notas(como(['REPRESENTANTE'], 'diego.inventado'));

    expect(deCamila.status).toBe(200);
    expect(deCamila.body).toEqual([
      expect.objectContaining({
        nota: 7.25,
        retroalimentacion: 'Corregido tras revisar.',
        tarea: expect.objectContaining({ id: tarea.id, titulo: tarea.titulo, tipo: tarea.tipo }),
        materia: expect.objectContaining({ nombre: 'Matemática' }),
        estudiante: expect.objectContaining({ nombres: 'Camila' }),
      }),
    ]);
    expect(deDiego.body).toEqual(deCamila.body);
  });

  it('Ana (compañera de curso) y su representante no ven la nota de Camila', async () => {
    const respuestas = await Promise.all([notas(como(['ESTUDIANTE'], 'ana.simulada')), notas(como(['REPRESENTANTE'], 'carmen.simulada'))]);

    expect(respuestas.map((r) => [r.status, r.body])).toEqual([
      [200, []],
      [200, []],
    ]);
  });

  it('Camila ve las actividades de su curso con su nota; Ana ve las mismas sin la nota de Camila', async () => {
    const misTareas = (token: string) => request(servidor()).get('/mis-tareas').set('Authorization', token);
    const [camila, ana, diego] = await Promise.all([
      misTareas(como(['ESTUDIANTE'], 'camila.inventado')),
      misTareas(como(['ESTUDIANTE'], 'ana.simulada')),
      misTareas(como(['REPRESENTANTE'], 'diego.inventado')),
    ]);
    expect([camila.status, ana.status, diego.status]).toEqual([200, 200, 200]);

    const deCamila = camila.body.find((t: { id: string }) => t.id === tarea.id);
    expect(deCamila).toMatchObject({ titulo: tarea.titulo, trimestre: expect.any(Number), materia: { nombre: expect.any(String) }, entrega: { nota: 7.25, retroalimentacion: 'Corregido tras revisar.' } });
    expect(camila.body.every((t: { estudiante: { id: string } }) => t.estudiante.id === estudiante('camila.inventado').id)).toBe(true);

    expect(ana.body.find((t: { id: string }) => t.id === tarea.id)).toMatchObject({ entrega: null });
    expect(diego.body.some((t: { id: string; estudiante: { id: string } }) => t.id === tarea.id && t.estudiante.id === estudiante('camila.inventado').id)).toBe(true);
  });

  it('/mis-tareas es solo para estudiante y representante', async () => {
    const [docente, anonimo] = await Promise.all([
      request(servidor()).get('/mis-tareas').set('Authorization', MARTA()),
      request(servidor()).get('/mis-tareas'),
    ]);
    expect([docente.status, anonimo.status]).toEqual([403, 401]);
  });

  it('el docente y la secretaría no usan /notas-tareas (403); sin token, 401', async () => {
    const [docente, secretaria, anonimo] = await Promise.all([
      notas(MARTA()),
      notas(`Bearer ${tokenValido(['SECRETARIA'])}`),
      request(servidor()).get('/notas-tareas'),
    ]);

    expect([docente.status, secretaria.status, anonimo.status]).toEqual([403, 403, 401]);
  });

  it('un docente de otra materia no puede calificar la tarea de Matemática', async () => {
    const respuesta = await calificar({ matriculaId: estudiante('ana.simulada').matriculaId, nota: 10, version: 0 }, como(['DOCENTE'], 'jorge.ejemplo'));

    expect(respuesta.status).toBe(403);
  });

  it('la docente obtiene la lista de su curso para calificar; otro docente recibe 403', async () => {
    const asignacion = datos.escenario!.asignaciones[0].id;
    const propia = await request(servidor()).get(`/asignaciones/${asignacion}/estudiantes`).set('Authorization', MARTA());
    const ajena = await request(servidor()).get(`/asignaciones/${asignacion}/estudiantes`).set('Authorization', como(['DOCENTE'], 'jorge.ejemplo'));

    expect(propia.status).toBe(200);
    expect(propia.body.map((e: { estudiante: { nombres: string } }) => e.estudiante.nombres)).toEqual(expect.arrayContaining(['Ana', 'Bruno', 'Camila']));
    expect(propia.body[0]).toEqual({ matriculaId: expect.any(String), estudiante: expect.objectContaining({ id: expect.any(String) }) });
    expect(ajena.status).toBe(403);
  });
});
