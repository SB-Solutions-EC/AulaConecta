import * as amqplib from 'amqplib';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { GenericContainer, StartedTestContainer, Wait } from 'testcontainers';
import { PrismaService } from '../src/base-datos/prisma.service';
import { EXCHANGE_EVENTOS, TIPO_FALTA_REGISTRADA, TIPO_PROMEDIO_BAJO } from '../src/outbox/eventos';
import { reservarAnios } from './anios-lectivos';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { cedulaFicticia, palabraFicticia } from './seguridad/datos-ficticios';
import { tokenValido } from './seguridad/tokens';

// Publicador de la outbox (T1223-M) contra un RabbitMQ REAL de Testcontainers: una nota baja o una falta marcada por
// la API dejan filas en la outbox, el publicador las lleva al exchange y el mensaje llega a una cola enlazada con el
// messageId de la fila y el cuerpo exacto del contrato de ms-notificaciones. Los datos son ficticios.

const IMAGEN_RABBITMQ = 'rabbitmq:3.13-alpine';
const anio = reservarAnios()();
const fecha = (texto: string): Date => new Date(`${texto}T00:00:00Z`);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface Recibido {
  messageId: string;
  clave: string;
  deliveryMode: number;
  contentType: string;
  cuerpo: Record<string, string>;
}

async function iniciarRabbit(): Promise<StartedTestContainer | undefined> {
  try {
    return await new GenericContainer(IMAGEN_RABBITMQ)
      // La imagen solo deja entrar a guest desde localhost; el puerto publicado llega desde fuera del contenedor
      .withEnvironment({ RABBITMQ_SERVER_ADDITIONAL_ERL_ARGS: '-rabbit loopback_users []' })
      .withExposedPorts(5672)
      .withWaitStrategy(Wait.forLogMessage(/Server startup complete/))
      .withStartupTimeout(120_000)
      .start();
  } catch (error) {
    console.warn(`Se omite la prueba con RabbitMQ real: no se pudo iniciar ${IMAGEN_RABBITMQ} (${(error as Error).message.slice(0, 120)})`);
    return undefined;
  }
}

/** El primer intento puede dar EOF aunque el log diga que arrancó: se reintenta hasta que acepte conexiones. */
async function conectarConReintentos(url: string): Promise<amqplib.ChannelModel> {
  let ultimo: unknown;
  for (let intento = 0; intento < 30; intento++) {
    try {
      return await amqplib.connect(url);
    } catch (error) {
      ultimo = error;
      await new Promise((listo) => setTimeout(listo, 1000));
    }
  }
  throw ultimo;
}

describe('Publicador de la outbox con RabbitMQ real', async () => {
  const rabbit = await iniciarRabbit();

  describe.skipIf(!rabbit)(`eventos de punta a punta${rabbit ? '' : ' (se omite: no hay Docker o no se pudo iniciar RabbitMQ)'}`, () => {
    let real: AplicacionReal;
    let prisma: PrismaService;
    let consumidor: amqplib.ChannelModel;
    const recibidos = new Map<string, Recibido>();
    const ids = { docente: randomUUID(), cuentaDocente: randomUUID(), estudiante: randomUUID(), asignacion: randomUUID(), matricula: randomUUID() };
    const representantes = [
      { id: randomUUID(), nombres: palabraFicticia(), apellidos: palabraFicticia() },
      { id: randomUUID(), nombres: palabraFicticia(), apellidos: palabraFicticia() },
    ];
    const nombres = { estudiante: `${palabraFicticia()} ${palabraFicticia()}`, materia: `Materia ${palabraFicticia()}` };
    const nombreDocente = { nombres: palabraFicticia(), apellidos: palabraFicticia() };
    const docente = (): string => `Bearer ${tokenValido(['DOCENTE'], { sub: ids.cuentaDocente })}`;

    async function crearPersona(id: string, tipo: 'DOCENTE' | 'ESTUDIANTE' | 'REPRESENTANTE', nombresPersona: string, apellidos: string, usuarioId?: string): Promise<void> {
      await prisma.persona.create({ data: { id, usuarioId, tipo, cedula: cedulaFicticia(), nombres: nombresPersona, apellidos } });
    }

    async function filasDe(tipo: string): Promise<{ id: string; publicadoEn: Date | null; payload: unknown }[]> {
      return prisma.outbox.findMany({ where: { tipo, payload: { path: ['estudianteId'], equals: ids.estudiante } }, orderBy: { creadoEn: 'asc' } });
    }

    const cuerpoBase = (periodo: string, representante: (typeof representantes)[number]): Record<string, string> => ({
      estudianteId: ids.estudiante,
      representanteId: representante.id,
      periodo,
      representante: `${representante.nombres} ${representante.apellidos}`,
      estudiante: nombres.estudiante,
      materia: nombres.materia,
      docente: `${nombreDocente.nombres} ${nombreDocente.apellidos}`,
    });

    beforeAll(async () => {
      const url = `amqp://guest:guest@${rabbit!.getHost()}:${rabbit!.getMappedPort(5672)}`;
      process.env.RABBITMQ_URL = url;
      process.env.OUTBOX_INTERVALO_MS = '200';

      // La parte del consumidor: exchange y cola enlazada (en producción la declara ms-notificaciones)
      consumidor = await conectarConReintentos(url);
      const canal = await consumidor.createChannel();
      await canal.assertExchange(EXCHANGE_EVENTOS, 'topic', { durable: true });
      const { queue } = await canal.assertQueue('', { exclusive: true });
      await canal.bindQueue(queue, EXCHANGE_EVENTOS, TIPO_PROMEDIO_BAJO);
      await canal.bindQueue(queue, EXCHANGE_EVENTOS, TIPO_FALTA_REGISTRADA);
      await canal.consume(
        queue,
        (mensaje) => {
          if (!mensaje) return;
          const messageId = String(mensaje.properties.messageId);
          recibidos.set(messageId, {
            messageId,
            clave: mensaje.fields.routingKey,
            deliveryMode: mensaje.properties.deliveryMode,
            contentType: mensaje.properties.contentType,
            cuerpo: JSON.parse(mensaje.content.toString()) as Record<string, string>,
          });
        },
        { noAck: true },
      );

      real = await crearAplicacionReal();
      prisma = real.app.get(PrismaService);

      const anioLectivoId = randomUUID();
      await prisma.anioLectivo.create({ data: { id: anioLectivoId, nombre: `${anio}-${anio + 1}`, fechaInicio: fecha(`${anio}-09-01`), fechaFin: fecha(`${anio + 1}-07-01`) } });
      const trimestres = [[1, `${anio}-09-01`, `${anio}-11-30`], [2, `${anio}-12-01`, `${anio + 1}-02-28`]] as const;
      for (const [numero, inicio, fin] of trimestres) {
        await prisma.periodo.create({ data: { id: randomUUID(), anioLectivoId, numero, fechaInicio: fecha(inicio), fechaFin: fecha(fin) } });
      }
      const curso = randomUUID();
      await prisma.curso.create({ data: { id: curso, anioLectivoId, nivel: '9no EGB', paralelo: 'A' } });
      const materia = randomUUID();
      await prisma.materia.create({ data: { id: materia, codigo: `M${randomUUID().slice(0, 8)}`.toUpperCase(), nombre: nombres.materia } });

      await crearPersona(ids.docente, 'DOCENTE', nombreDocente.nombres, nombreDocente.apellidos, ids.cuentaDocente);
      const [nombreEstudiante, ...apellido] = nombres.estudiante.split(' ');
      await crearPersona(ids.estudiante, 'ESTUDIANTE', nombreEstudiante, apellido.join(' '));
      for (const representante of representantes) {
        await crearPersona(representante.id, 'REPRESENTANTE', representante.nombres, representante.apellidos);
        await prisma.representacion.create({ data: { id: randomUUID(), estudianteId: ids.estudiante, representanteId: representante.id, parentesco: 'Madre' } });
      }
      await prisma.asignacion.create({ data: { id: ids.asignacion, docenteId: ids.docente, materiaId: materia, cursoId: curso } });
      await prisma.matricula.create({ data: { id: ids.matricula, estudianteId: ids.estudiante, cursoId: curso, codigoMatricula: `C-${randomUUID().slice(0, 8)}` } });
    });

    afterAll(async () => {
      await real?.cerrar();
      await consumidor?.close().catch(() => undefined);
      await rabbit?.stop();
      delete process.env.RABBITMQ_URL;
      delete process.env.OUTBOX_INTERVALO_MS;
    });

    async function esperarPublicadas(tipo: string, cantidad: number): Promise<{ id: string; payload: unknown }[]> {
      await vi.waitFor(
        async () => {
          const filas = await filasDe(tipo);
          expect(filas).toHaveLength(cantidad);
          expect(filas.every((fila) => fila.publicadoEn !== null)).toBe(true);
          expect(filas.every((fila) => recibidos.has(fila.id))).toBe(true);
        },
        { timeout: 30_000, interval: 250 },
      );
      return filasDe(tipo);
    }

    it('una nota baja publica un promedio_bajo por representante con el cuerpo exacto del contrato', async () => {
      const respuesta = await request(real.servidor())
        .put('/calificaciones')
        .set('Authorization', docente())
        .send({ asignacionId: ids.asignacion, matriculaId: ids.matricula, trimestre: 1, aportesBloque1: [4, 5, 4, 5, 4], aportesBloque2: [5, 4, 5, 4, 5], refuerzo: null, notaProyecto: 5, notaExamen: 5, version: 0 });
      expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
      expect(respuesta.body.notaFinal).toBeLessThan(7);

      const filas = await esperarPublicadas(TIPO_PROMEDIO_BAJO, 2);

      // Las dos filas se escriben en la misma transacción (mismo creado_en): el orden entre ellas no importa
      expect(new Set(filas.map((fila) => recibidos.get(fila.id)?.cuerpo.representanteId))).toEqual(new Set(representantes.map((r) => r.id)));
      for (const fila of filas) {
        const mensaje = recibidos.get(fila.id)!;
        const representante = representantes.find((r) => r.id === mensaje.cuerpo.representanteId)!;
        expect(mensaje.messageId).toMatch(UUID);
        expect(mensaje).toMatchObject({ clave: TIPO_PROMEDIO_BAJO, deliveryMode: 2, contentType: 'application/json' });
        expect(mensaje.cuerpo).toEqual(cuerpoBase(`${anio}-${anio + 1}-T1`, representante));
        // RNF-05: ni la nota viaja en el evento
        expect(JSON.stringify(mensaje.cuerpo)).not.toContain(String(respuesta.body.notaFinal));
      }
    });

    it('guardar de nuevo una nota ya baja no genera otro evento', async () => {
      const actual = await request(real.servidor()).get(`/calificaciones?asignacionId=${ids.asignacion}&trimestre=1`).set('Authorization', docente());
      const guardada = actual.body[0];
      const respuesta = await request(real.servidor())
        .put('/calificaciones')
        .set('Authorization', docente())
        .send({ asignacionId: ids.asignacion, matriculaId: ids.matricula, trimestre: 1, aportesBloque1: [3, 3, 3, 3, 3], aportesBloque2: [3, 3, 3, 3, 3], refuerzo: null, notaProyecto: 3, notaExamen: 3, version: guardada.version });
      expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);

      expect(await filasDe(TIPO_PROMEDIO_BAJO)).toHaveLength(2);
    });

    it('una falta marcada por la API publica una falta_registrada por representante con fecha y dia', async () => {
      const dia = `${anio}-09-10`;
      const respuesta = await request(real.servidor())
        .put('/asistencias')
        .set('Authorization', docente())
        .send({ asignacionId: ids.asignacion, matriculaId: ids.matricula, fecha: dia, estado: 'FALTA', version: 0 });
      expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);

      const filas = await esperarPublicadas(TIPO_FALTA_REGISTRADA, 2);

      // Las dos filas se escriben en la misma transacción (mismo creado_en): el orden entre ellas no importa
      expect(new Set(filas.map((fila) => recibidos.get(fila.id)?.cuerpo.representanteId))).toEqual(new Set(representantes.map((r) => r.id)));
      for (const fila of filas) {
        const mensaje = recibidos.get(fila.id)!;
        const representante = representantes.find((r) => r.id === mensaje.cuerpo.representanteId)!;
        expect(mensaje.messageId).toMatch(UUID);
        expect(mensaje).toMatchObject({ clave: TIPO_FALTA_REGISTRADA, deliveryMode: 2, contentType: 'application/json' });
        expect(mensaje.cuerpo).toEqual({ ...cuerpoBase(`${anio}-${anio + 1}-T1`, representante), fecha: `10/09/${anio}`, dia });
      }
    });

    it('volver a guardar la misma falta no repite el aviso', async () => {
      const dia = `${anio}-09-10`;
      const respuesta = await request(real.servidor())
        .put('/asistencias')
        .set('Authorization', docente())
        .send({ asignacionId: ids.asignacion, matriculaId: ids.matricula, fecha: dia, estado: 'FALTA', version: 1 });
      expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);

      expect(await filasDe(TIPO_FALTA_REGISTRADA)).toHaveLength(2);
    });
  });
});
