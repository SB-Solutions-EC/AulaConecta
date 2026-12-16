import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import request from 'supertest';
import { PrismaService } from '../src/base-datos/prisma.service';
import { leerDatosPrueba, sembrar } from '../src/semilla/sembrar';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { tokenValido } from './seguridad/tokens';

// Flujo completo de la planificación ERCA (RF-09 a RF-14) con el escenario de datos de prueba:
// marta.ficticia planifica Matemática de 8vo A, el vicerrectorado la devuelve con observaciones, ella corrige,
// la reenvía y se aprueba. Además: quién puede hacer cada paso, versiones viejas y texto literal.

const datos = leerDatosPrueba(resolve(__dirname, '../../../infra/datos-prueba/datos.json'));
const personas = [...datos.docentes, ...datos.representantes, ...datos.estudiantes] as { nombreUsuario?: string; usuarioId: string }[];
const como = (roles: string[], usuario?: string): string =>
  `Bearer ${tokenValido(roles, usuario ? { sub: personas.find((p) => p.nombreUsuario === usuario)!.usuarioId } : {})}`;
const MARTA = (): string => como(['DOCENTE'], 'marta.ficticia');
const JORGE = (): string => como(['DOCENTE'], 'jorge.ejemplo');
const VICERRECTORADO = como(['ADMIN']);
const asignacion = datos.escenario!.asignaciones[0].id;

let real: AplicacionReal;
const pedir = (metodo: 'get' | 'post' | 'put', ruta: string, token?: string, cuerpo?: object): request.Test => {
  const r = request(real.servidor())[metodo](ruta);
  if (token) r.set('Authorization', token);
  return cuerpo ? r.send(cuerpo) : r;
};

const DATOS = {
  objetivoAprendizaje: 'Resolver operaciones con números enteros en situaciones cotidianas.',
  ejesTransversales: 'Interculturalidad',
  estandarAprendizaje: 'M.4.1',
  adaptacionesDua: 'Material concreto y apoyo visual.',
};
const semana = (numero: number, cambios: object = {}) => ({
  numero,
  inicio: '2026-09-07',
  fin: '2026-09-11',
  contenido: {
    destrezas: 'M.4.1.1',
    experiencia: 'Juego de temperaturas bajo cero.',
    reflexion: '¿Qué pasa al restar a un número menor otro mayor?',
    conceptualizacion: 'Recta numérica y valor absoluto.',
    aplicacion: 'Ejercicios 1 al 20.',
    recursos: 'Termómetro, recta numérica',
    indicadoresEvaluacion: 'I.M.4.1.1',
  },
  ...cambios,
});

beforeAll(async () => {
  real = await crearAplicacionReal();
  const prisma = real.app.get(PrismaService);
  await sembrar(prisma as never, datos);
  // La base de pruebas puede venir de una ejecución anterior: se parte sin planificaciones en esta asignación
  await prisma.planificacion.deleteMany({ where: { asignacionId: asignacion } });
});

afterAll(async () => {
  await real?.cerrar();
});

describe('Planificación ERCA: del borrador a la aprobación', () => {
  const id = randomUUID();
  let version = 0;

  it('la docente crea la unidad en BORRADOR; la misma unidad dos veces da 409', async () => {
    const creada = await pedir('post', '/planificaciones', MARTA(), { id, asignacionId: asignacion, unidad: 1, titulo: 'Números enteros', datosInformativos: DATOS });
    expect(creada.status, creada.text).toBe(201);
    expect(creada.body).toMatchObject({ id, estado: 'BORRADOR', unidad: 1, semanas: [], observaciones: [], version: 1 });
    version = creada.body.version;

    const repetida = await pedir('post', '/planificaciones', MARTA(), { asignacionId: asignacion, unidad: 1, titulo: 'Otra', datosInformativos: DATOS });
    expect(repetida.status).toBe(409);
  });

  it('otro docente no puede planificar ni ver la asignación ajena (403 / 404)', async () => {
    const crear = await pedir('post', '/planificaciones', JORGE(), { asignacionId: asignacion, unidad: 2, titulo: 'Ajena', datosInformativos: DATOS });
    const ver = await pedir('get', `/planificaciones/${id}`, JORGE());
    const inventada = await pedir('get', `/planificaciones/${randomUUID()}`, JORGE());
    const lista = await pedir('get', '/planificaciones', JORGE());

    expect(crear.status).toBe(403);
    expect([ver.status, inventada.status]).toEqual([404, 404]);
    expect(ver.body).toMatchObject({ codigo: inventada.body.codigo, mensaje: inventada.body.mensaje });
    expect(lista.body.map((p: { id: string }) => p.id)).not.toContain(id);
  });

  it('el estudiante y el representante no acceden (403)', async () => {
    const [est, rep] = await Promise.all([pedir('get', '/planificaciones', como(['ESTUDIANTE'], 'camila.inventado')), pedir('get', '/planificaciones', como(['REPRESENTANTE'], 'diego.inventado'))]);
    expect([est.status, rep.status]).toEqual([403, 403]);
  });

  it('caso erróneo: no se envía a revisión sin semanas ERCA', async () => {
    const respuesta = await pedir('post', `/planificaciones/${id}/estado`, MARTA(), { estado: 'EN_REVISION', version });
    expect(respuesta.status).toBe(400);
    expect(respuesta.body.codigo).toBe('PLANIFICACION_INCOMPLETA');
  });

  it('rechaza semanas inválidas y documentos con estructura anidada', async () => {
    const fechas = await pedir('put', `/planificaciones/${id}`, MARTA(), { titulo: 'Números enteros', datosInformativos: DATOS, semanas: [semana(1, { inicio: '2026-09-11', fin: '2026-09-07' })], version });
    const repetidas = await pedir('put', `/planificaciones/${id}`, MARTA(), { titulo: 'Números enteros', datosInformativos: DATOS, semanas: [semana(1), semana(1)], version });
    const anidado = await pedir('put', `/planificaciones/${id}`, MARTA(), { titulo: 'Números enteros', datosInformativos: { objetivo: { $gt: '' } }, version });
    expect([fechas.status, repetidas.status, anidado.status]).toEqual([400, 400, 400]);
  });

  it('agrega dos semanas; el texto se guarda literal', async () => {
    const xss = '<img src=x onerror=alert(1)> Recta numérica';
    const respuesta = await pedir('put', `/planificaciones/${id}`, MARTA(), {
      titulo: 'Números enteros',
      datosInformativos: DATOS,
      semanas: [semana(1), semana(2, { inicio: '2026-09-14', fin: '2026-09-18', contenido: { ...semana(2).contenido, conceptualizacion: xss } })],
      version,
    });
    expect(respuesta.status, respuesta.text).toBe(200);
    expect(respuesta.body.semanas).toHaveLength(2);
    expect(respuesta.body.semanas[1].contenido.conceptualizacion).toBe(xss);
    version = respuesta.body.version;
  });

  it('con una versión vieja responde 409', async () => {
    const respuesta = await pedir('put', `/planificaciones/${id}`, MARTA(), { titulo: 'Números enteros', datosInformativos: DATOS, version: version - 1 });
    expect(respuesta.status).toBe(409);
  });

  it('la docente la envía a revisión y ya no puede editarla', async () => {
    const enviada = await pedir('post', `/planificaciones/${id}/estado`, MARTA(), { estado: 'EN_REVISION', version });
    expect(enviada.status, enviada.text).toBe(200);
    expect(enviada.body.estado).toBe('EN_REVISION');
    expect(enviada.body.enviadaEn).toEqual(expect.any(String));
    version = enviada.body.version;

    const edicion = await pedir('put', `/planificaciones/${id}`, MARTA(), { titulo: 'Cambio', datosInformativos: DATOS, version });
    expect(edicion.status).toBe(409);
  });

  it('la docente no puede aprobarse a sí misma ni observar', async () => {
    const aprobar = await pedir('post', `/planificaciones/${id}/estado`, MARTA(), { estado: 'APROBADA', version });
    const observar = await pedir('post', `/planificaciones/${id}/observaciones`, MARTA(), { campo: 'titulo', texto: 'x' });
    expect([aprobar.status, observar.status]).toEqual([403, 403]);
  });

  it('el vicerrectorado no puede devolverla sin observaciones', async () => {
    const respuesta = await pedir('post', `/planificaciones/${id}/estado`, VICERRECTORADO, { estado: 'CON_OBSERVACIONES', version });
    expect(respuesta.status).toBe(400);
    expect(respuesta.body.codigo).toBe('SIN_OBSERVACIONES');
  });

  it('el vicerrectorado observa la semana 2 y la devuelve', async () => {
    const observacion = await pedir('post', `/planificaciones/${id}/observaciones`, VICERRECTORADO, {
      campo: 'semana_2.conceptualizacion',
      texto: 'Falta relacionar la recta numérica con el valor absoluto.',
    });
    expect(observacion.status, observacion.text).toBe(201);
    expect(observacion.body).toMatchObject({ campo: 'semana_2.conceptualizacion', resuelta: false });

    const devuelta = await pedir('post', `/planificaciones/${id}/estado`, VICERRECTORADO, { estado: 'CON_OBSERVACIONES', version });
    expect(devuelta.status, devuelta.text).toBe(200);
    expect(devuelta.body.estado).toBe('CON_OBSERVACIONES');
    expect(devuelta.body.observaciones).toHaveLength(1);
    version = devuelta.body.version;
  });

  it('la docente corrige y la reenvía: la observación queda atendida', async () => {
    const corregida = await pedir('put', `/planificaciones/${id}`, MARTA(), {
      titulo: 'Números enteros',
      datosInformativos: DATOS,
      semanas: [semana(1), semana(2, { inicio: '2026-09-14', fin: '2026-09-18', contenido: { ...semana(2).contenido, conceptualizacion: 'Recta numérica y valor absoluto como distancia al cero.' } })],
      version,
    });
    expect(corregida.status, corregida.text).toBe(200);
    version = corregida.body.version;

    const reenviada = await pedir('post', `/planificaciones/${id}/estado`, MARTA(), { estado: 'EN_REVISION', version });
    expect(reenviada.status).toBe(200);
    expect(reenviada.body.observaciones.every((o: { resuelta: boolean }) => o.resuelta)).toBe(true);
    version = reenviada.body.version;
  });

  it('el vicerrectorado la ve en su bandeja y la aprueba; aprobada ya no cambia de estado', async () => {
    const bandeja = await pedir('get', '/planificaciones?estado=EN_REVISION', VICERRECTORADO);
    expect(bandeja.body.map((p: { id: string }) => p.id)).toContain(id);

    const aprobada = await pedir('post', `/planificaciones/${id}/estado`, VICERRECTORADO, { estado: 'APROBADA', version });
    expect(aprobada.status, aprobada.text).toBe(200);
    expect(aprobada.body).toMatchObject({ estado: 'APROBADA', revisadaEn: expect.any(String) });

    const otra = await pedir('post', `/planificaciones/${id}/estado`, MARTA(), { estado: 'EN_REVISION', version: aprobada.body.version });
    expect(otra.status).toBe(409);
  });

  it('el historial muestra cada paso en orden; otro docente no lo ve', async () => {
    const historial = await pedir('get', `/auditoria?entidad=PLANIFICACION&entidadId=${id}`, MARTA());
    expect(historial.status).toBe(200);
    expect(historial.body.map((e: { accion: string }) => e.accion)).toEqual(['CREATE', 'UPDATE', 'ENVIO', 'DEVOLUCION', 'UPDATE', 'REENVIO', 'APROBACION']);

    const ajeno = await pedir('get', `/auditoria?entidad=PLANIFICACION&entidadId=${id}`, JORGE());
    expect(ajeno.status).toBe(404);
  });

  it('sin token responde 401', async () => {
    const respuesta = await pedir('get', '/planificaciones');
    expect(respuesta.status).toBe(401);
  });
});
