import { randomUUID } from 'node:crypto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SolicitudParametro } from '../src/parametros/solicitudes.dto';
import { PrismaService } from '../src/base-datos/prisma.service';
import { ServicioCalificaciones } from '../src/calificaciones/calificaciones.service';
import { TIPO_PROMEDIO_BAJO } from '../src/outbox/eventos';
import { CLAVE_PONDERACIONES, ServicioParametros } from '../src/parametros/parametros.service';
import { reservarAnios } from './anios-lectivos';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { cedulaFicticia, palabraFicticia } from './seguridad/datos-ficticios';

// Lo que cambia a mitad de una escritura de notas (RN-18, RNF-10): cierre del trimestre, ponderaciones nuevas,
// dos recálculos cruzados y estudiantes retirados. Datos ficticios sobre el PostgreSQL de Testcontainers.

const anio = reservarAnios()();
const fecha = (texto: string): Date => new Date(`${texto}T00:00:00Z`);
const ADMIN = { id: randomUUID(), roles: ['ADMIN'] } as never;
const DOCENTE = { id: randomUUID(), roles: ['DOCENTE'] } as never;
const DIEZ = [10, 10, 10, 10, 10];
const OFICIALES = { aportes: 70, proyecto: 15, examen: 15 };

describe('Notas con cambios simultáneos', () => {
  let real: AplicacionReal;
  let prisma: PrismaService;
  let parametros: ServicioParametros;
  let calificaciones: ServicioCalificaciones;
  const anioLectivoId = randomUUID();
  const periodoId = randomUUID();
  const cursoId = randomUUID();
  const asignacionId = randomUUID();

  const cambiarPonderaciones = async (valor: Record<string, number>): Promise<unknown> => {
    const { version } = await prisma.parametro.findUniqueOrThrow({ where: { clave: CLAVE_PONDERACIONES } });
    return parametros.actualizar({ clave: CLAVE_PONDERACIONES, valor, version }, ADMIN);
  };

  /** Matrícula nueva con su calificación de 10 en aportes y 5 en proyecto y examen (8,50 con las oficiales). */
  async function crearEstudiante(estado = 'ACTIVA'): Promise<{ estudianteId: string; matriculaId: string }> {
    const estudianteId = randomUUID();
    const matriculaId = randomUUID();
    const representanteId = randomUUID();
    for (const [id, tipo] of [[estudianteId, 'ESTUDIANTE'], [representanteId, 'REPRESENTANTE']] as const) {
      await prisma.persona.create({ data: { id, tipo, cedula: cedulaFicticia(), nombres: palabraFicticia(), apellidos: palabraFicticia() } });
    }
    await prisma.representacion.create({ data: { id: randomUUID(), estudianteId, representanteId, parentesco: 'Madre' } });
    await prisma.matricula.create({ data: { id: matriculaId, estudianteId, cursoId, estado: estado as never, codigoMatricula: `C-${randomUUID().slice(0, 8)}` } });
    return { estudianteId, matriculaId };
  }

  const crearNota = (matriculaId: string) =>
    prisma.calificacion.create({
      data: { id: randomUUID(), matriculaId, asignacionId, periodoId, aportesBloque1: DIEZ, aportesBloque2: DIEZ, notaProyecto: 5, notaExamen: 5, notaFinal: 8.5, cualitativo: 'B+' },
    });

  const solicitud = (matriculaId: string) => ({
    asignacionId,
    matriculaId,
    trimestre: 1,
    aportesBloque1: DIEZ,
    aportesBloque2: DIEZ,
    refuerzo: null,
    notaProyecto: 5,
    notaExamen: 5,
    version: 0,
  });

  beforeAll(async () => {
    real = await crearAplicacionReal();
    prisma = real.app.get(PrismaService);
    parametros = real.app.get(ServicioParametros);
    calificaciones = real.app.get(ServicioCalificaciones);

    await prisma.anioLectivo.create({ data: { id: anioLectivoId, nombre: `${anio}-${anio + 1}`, fechaInicio: fecha(`${anio}-09-01`), fechaFin: fecha(`${anio + 1}-07-01`) } });
    await prisma.periodo.create({ data: { id: periodoId, anioLectivoId, numero: 1, fechaInicio: fecha(`${anio}-09-01`), fechaFin: fecha(`${anio}-11-30`) } });
    await prisma.curso.create({ data: { id: cursoId, anioLectivoId, nivel: '9no EGB', paralelo: 'B' } });
    const materiaId = randomUUID();
    await prisma.materia.create({ data: { id: materiaId, codigo: `M${randomUUID().slice(0, 8)}`.toUpperCase(), nombre: `Materia ${palabraFicticia()}` } });
    const docenteId = randomUUID();
    await prisma.persona.create({ data: { id: docenteId, tipo: 'DOCENTE', usuarioId: (DOCENTE as { id: string }).id, cedula: cedulaFicticia(), nombres: palabraFicticia(), apellidos: palabraFicticia() } });
    await prisma.asignacion.create({ data: { id: asignacionId, docenteId, materiaId, cursoId } });
  });

  beforeEach(async () => {
    await prisma.periodo.update({ where: { id: periodoId }, data: { cerrado: false } });
    await cambiarPonderaciones(OFICIALES);
  });

  afterAll(async () => {
    await cambiarPonderaciones(OFICIALES);
    await real?.cerrar();
  });

  /** Ejecuta `accion` justo después de la primera llamada a `metodo`, antes de que quien llamó siga. */
  async function entreLecturaYEscritura(metodo: 'findUnique' | 'findMany', accion: () => Promise<unknown>, operacion: () => Promise<unknown>): Promise<unknown> {
    const original = prisma.calificacion[metodo].bind(prisma.calificacion) as (...a: unknown[]) => Promise<unknown>;
    let disparado = false;
    const espia = vi.spyOn(prisma.calificacion, metodo).mockImplementation((async (...argumentos: unknown[]) => {
      const resultado = await original(...argumentos);
      if (!disparado) {
        disparado = true;
        await accion();
      }
      return resultado;
    }) as never);
    try {
      return await operacion();
    } finally {
      espia.mockRestore();
    }
  }

  it('no guarda la nota si el trimestre se cierra mientras se guarda', async () => {
    const { matriculaId } = await crearEstudiante();

    const guardado = entreLecturaYEscritura(
      'findUnique',
      () => prisma.periodo.update({ where: { id: periodoId }, data: { cerrado: true } }),
      () => calificaciones.guardar(solicitud(matriculaId), DOCENTE),
    );

    await expect(guardado).rejects.toMatchObject({ codigo: 'TRIMESTRE_CERRADO' });
    expect(await prisma.calificacion.count({ where: { matriculaId } })).toBe(0);
  });

  it('usa las ponderaciones nuevas si cambian mientras se guarda', async () => {
    const { matriculaId } = await crearEstudiante();

    await entreLecturaYEscritura(
      'findUnique',
      () => cambiarPonderaciones({ aportes: 20, proyecto: 40, examen: 40 }),
      () => calificaciones.guardar(solicitud(matriculaId), DOCENTE),
    );

    const fila = await prisma.calificacion.findFirstOrThrow({ where: { matriculaId } });
    expect(Number(fila.notaFinal)).toBe(6);
  });

  it('un recálculo que quedó atrás no pisa al de las ponderaciones más nuevas', async () => {
    const { matriculaId } = await crearEstudiante();
    const { id } = await crearNota(matriculaId);

    // El primer cambio (20/40/40) ya leyó las notas cuando entra el segundo (50/25/25)
    await entreLecturaYEscritura(
      'findMany',
      () => cambiarPonderaciones({ aportes: 50, proyecto: 25, examen: 25 }),
      () => cambiarPonderaciones({ aportes: 20, proyecto: 40, examen: 40 }),
    );

    expect(Number((await prisma.calificacion.findUniqueOrThrow({ where: { id } })).notaFinal)).toBe(7.5);
  });

  it('al arrancar termina un recálculo que quedó a medias', async () => {
    const { matriculaId } = await crearEstudiante();
    const { id } = await crearNota(matriculaId);
    // Como tras un reinicio: ponderaciones nuevas guardadas y la nota todavía con las anteriores
    await cambiarPonderaciones({ aportes: 20, proyecto: 40, examen: 40 });
    await prisma.calificacion.update({ where: { id }, data: { notaFinal: 8.5 } });

    await parametros.retomarRecalculo();

    expect(Number((await prisma.calificacion.findUniqueOrThrow({ where: { id } })).notaFinal)).toBe(6);
  });

  it('recalcula la nota de un retirado sin avisar a su representante', async () => {
    const { estudianteId, matriculaId } = await crearEstudiante('RETIRADA');
    const { id } = await crearNota(matriculaId);

    await cambiarPonderaciones({ aportes: 20, proyecto: 40, examen: 40 });

    expect(Number((await prisma.calificacion.findUniqueOrThrow({ where: { id } })).notaFinal)).toBe(6);
    expect(await prisma.outbox.count({ where: { tipo: TIPO_PROMEDIO_BAJO, payload: { path: ['estudianteId'], equals: estudianteId } } })).toBe(0);
  });
});

describe('Clave de un parámetro', () => {
  it('rechaza el carácter NUL antes de llegar a la base', async () => {
    const solicitud = plainToInstance(SolicitudParametro, { clave: `a${String.fromCharCode(0)}b`, valor: {}, version: 0 });

    expect((await validate(solicitud)).map((e) => e.property)).toEqual(['clave']);
  });
});
