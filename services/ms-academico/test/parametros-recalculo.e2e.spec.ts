import { randomUUID } from 'node:crypto';
import { PrismaService } from '../src/base-datos/prisma.service';
import { TIPO_PROMEDIO_BAJO } from '../src/outbox/eventos';
import { CLAVE_PONDERACIONES, ServicioParametros } from '../src/parametros/parametros.service';
import { reservarAnios } from './anios-lectivos';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { cedulaFicticia, palabraFicticia } from './seguridad/datos-ficticios';

// Recálculo de ponderaciones (RNF-10) con aviso de promedio bajo (T1223-M): bloqueo optimista, auditoría y evento
// en la misma transacción de cada nota. Datos ficticios sobre el PostgreSQL de Testcontainers.

const anio = reservarAnios()();
const fecha = (texto: string): Date => new Date(`${texto}T00:00:00Z`);
const ADMIN = { id: randomUUID(), roles: ['ADMIN'] } as never;
const DIEZ = [10, 10, 10, 10, 10];
const NUEVAS = { aportes: 20, proyecto: 40, examen: 40 };
const OFICIALES = { aportes: 70, proyecto: 15, examen: 15 };

describe('Recálculo de ponderaciones que baja notas de 7', () => {
  let real: AplicacionReal;
  let prisma: PrismaService;
  let parametros: ServicioParametros;
  const representante = { id: randomUUID(), nombres: palabraFicticia(), apellidos: palabraFicticia() };
  const nombresEstudiante = { nombres: palabraFicticia(), apellidos: palabraFicticia() };
  const calificaciones: Record<'baja' | 'yaBaja' | 'sube' | 'cerrada' | 'carrera', { id: string; estudianteId: string }> = {
    baja: { id: randomUUID(), estudianteId: randomUUID() },
    yaBaja: { id: randomUUID(), estudianteId: randomUUID() },
    sube: { id: randomUUID(), estudianteId: randomUUID() },
    cerrada: { id: randomUUID(), estudianteId: randomUUID() },
    carrera: { id: randomUUID(), estudianteId: randomUUID() },
  };
  const nombreMateria = `Materia ${palabraFicticia()}`;
  let docenteEsperado = '';

  async function versionParametro(): Promise<number> {
    return (await prisma.parametro.findUniqueOrThrow({ where: { clave: CLAVE_PONDERACIONES } })).version;
  }
  const cambiarPonderaciones = async (valor: Record<string, number>): Promise<unknown> =>
    parametros.actualizar({ clave: CLAVE_PONDERACIONES, valor, version: await versionParametro() }, ADMIN);
  const filaDe = (clave: keyof typeof calificaciones) => prisma.calificacion.findUniqueOrThrow({ where: { id: calificaciones[clave].id } });
  const eventosDe = (clave: keyof typeof calificaciones) =>
    prisma.outbox.findMany({ where: { tipo: TIPO_PROMEDIO_BAJO, payload: { path: ['estudianteId'], equals: calificaciones[clave].estudianteId } } });

  beforeAll(async () => {
    real = await crearAplicacionReal();
    prisma = real.app.get(PrismaService);
    parametros = real.app.get(ServicioParametros);
    await cambiarPonderaciones(OFICIALES);

    const anioLectivoId = randomUUID();
    await prisma.anioLectivo.create({ data: { id: anioLectivoId, nombre: `${anio}-${anio + 1}`, fechaInicio: fecha(`${anio}-09-01`), fechaFin: fecha(`${anio + 1}-07-01`) } });
    const abierto = randomUUID();
    const cerrado = randomUUID();
    await prisma.periodo.create({ data: { id: abierto, anioLectivoId, numero: 1, fechaInicio: fecha(`${anio}-09-01`), fechaFin: fecha(`${anio}-11-30`) } });
    await prisma.periodo.create({ data: { id: cerrado, anioLectivoId, numero: 2, cerrado: true, fechaInicio: fecha(`${anio}-12-01`), fechaFin: fecha(`${anio + 1}-02-28`) } });
    const curso = randomUUID();
    await prisma.curso.create({ data: { id: curso, anioLectivoId, nivel: '9no EGB', paralelo: 'A' } });
    const materia = randomUUID();
    await prisma.materia.create({ data: { id: materia, codigo: `M${randomUUID().slice(0, 8)}`.toUpperCase(), nombre: nombreMateria } });
    const docente = randomUUID();
    const nombreDocente = { nombres: palabraFicticia(), apellidos: palabraFicticia() };
    await prisma.persona.create({ data: { id: docente, tipo: 'DOCENTE', cedula: cedulaFicticia(), ...nombreDocente } });
    docenteEsperado = `${nombreDocente.nombres} ${nombreDocente.apellidos}`;
    await prisma.persona.create({ data: { id: representante.id, tipo: 'REPRESENTANTE', cedula: cedulaFicticia(), nombres: representante.nombres, apellidos: representante.apellidos } });
    const asignacion = randomUUID();
    await prisma.asignacion.create({ data: { id: asignacion, docenteId: docente, materiaId: materia, cursoId: curso } });

    // Datos por caso: aportes, proyecto, examen y la nota final que ya estaba guardada
    const casos: [keyof typeof calificaciones, number[], number, number, number, string][] = [
      ['baja', DIEZ, 5, 5, 8.5, abierto],
      ['yaBaja', DIEZ, 5, 5, 5, abierto],
      ['sube', [4, 4, 4, 4, 4], 10, 10, 5.8, abierto],
      ['cerrada', DIEZ, 5, 5, 8.5, cerrado],
      ['carrera', DIEZ, 5, 5, 8.5, abierto],
    ];
    for (const [clave, aportes, proyecto, examen, notaFinal, periodoId] of casos) {
      const { id, estudianteId } = calificaciones[clave];
      await prisma.persona.create({ data: { id: estudianteId, tipo: 'ESTUDIANTE', cedula: cedulaFicticia(), ...nombresEstudiante } });
      await prisma.representacion.create({ data: { id: randomUUID(), estudianteId, representanteId: representante.id, parentesco: 'Madre' } });
      const matriculaId = randomUUID();
      await prisma.matricula.create({ data: { id: matriculaId, estudianteId, cursoId: curso, codigoMatricula: `C-${randomUUID().slice(0, 8)}` } });
      await prisma.calificacion.create({
        data: { id, matriculaId, asignacionId: asignacion, periodoId, aportesBloque1: aportes, aportesBloque2: aportes, notaProyecto: proyecto, notaExamen: examen, notaFinal, cualitativo: 'B+' },
      });
    }
  });

  afterAll(async () => {
    await cambiarPonderaciones(OFICIALES);
    await real?.cerrar();
  });

  describe('con un guardado concurrente del docente entre la lectura y la escritura', () => {
    beforeAll(async () => {
      const original = prisma.calificacion.findMany.bind(prisma.calificacion);
      let disparado = false;
      const espia = vi.spyOn(prisma.calificacion, 'findMany').mockImplementation((async (...argumentos: Parameters<typeof original>) => {
        const filas = await original(...argumentos);
        if (!disparado && filas.some((fila) => fila.id === calificaciones.carrera.id)) {
          disparado = true;
          // El docente guarda otros aportes justo después de que el recálculo leyó la fila
          await prisma.calificacion.update({
            where: { id: calificaciones.carrera.id },
            data: { aportesBloque1: [2, 2, 2, 2, 2], aportesBloque2: [2, 2, 2, 2, 2], notaFinal: 3, version: { increment: 1 } },
          });
        }
        return filas;
      }) as never);
      try {
        await cambiarPonderaciones(NUEVAS);
      } finally {
        espia.mockRestore();
      }
    });

    it('no pisa lo que guardó el docente: recalcula con sus aportes nuevos', async () => {
      const fila = await filaDe('carrera');

      expect(fila.aportesBloque1.map(Number)).toEqual([2, 2, 2, 2, 2]);
      // 20 % de 2 + 40 % de 5 + 40 % de 5 = 4,40; con los aportes viejos habría dado 6,00
      expect(Number(fila.notaFinal)).toBe(4.4);
      expect(fila.version).toBe(3);
    });

    it('una nota que baja de 7 escribe un evento por representante con el contrato exacto', async () => {
      const eventos = await eventosDe('baja');

      expect(eventos).toHaveLength(1);
      expect(eventos[0].payload).toEqual({
        estudianteId: calificaciones.baja.estudianteId,
        representanteId: representante.id,
        periodo: `${anio}-${anio + 1}-T1`,
        representante: `${representante.nombres} ${representante.apellidos}`,
        estudiante: `${nombresEstudiante.nombres} ${nombresEstudiante.apellidos}`,
        materia: nombreMateria,
        docente: docenteEsperado,
      });
    });

    it('una nota que ya estaba por debajo de 7 no genera evento', async () => {
      expect(await eventosDe('yaBaja')).toHaveLength(0);
      expect(Number((await filaDe('yaBaja')).notaFinal)).toBe(6);
    });

    it('una nota que sube no genera evento', async () => {
      expect(await eventosDe('sube')).toHaveLength(0);
      expect(Number((await filaDe('sube')).notaFinal)).toBe(8.8);
    });

    it('la carrera con el docente no genera evento si ya estaba baja', async () => {
      expect(await eventosDe('carrera')).toHaveLength(0);
    });

    it('incrementa la versión y deja la auditoría del recálculo', async () => {
      const fila = await filaDe('baja');
      const auditoria = await prisma.auditoria.findMany({ where: { entidad: 'CALIFICACION', registroId: fila.id } });

      expect(fila.version).toBe(2);
      expect(Number(fila.notaFinal)).toBe(6);
      expect(auditoria).toHaveLength(1);
      expect(auditoria[0]).toMatchObject({ accion: 'UPDATE', usuarioId: (ADMIN as { id: string }).id });
      expect(auditoria[0].valorAnterior).toMatchObject({ notaFinal: 8.5 });
      expect(auditoria[0].valorNuevo).toMatchObject({ notaFinal: 6 });
    });

    it('no toca los trimestres cerrados', async () => {
      const fila = await filaDe('cerrada');

      expect(Number(fila.notaFinal)).toBe(8.5);
      expect(fila.version).toBe(1);
      expect(await eventosDe('cerrada')).toHaveLength(0);
    });
  });
});
