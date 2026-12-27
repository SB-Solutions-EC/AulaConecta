import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/base-datos/prisma.service';
import { reservarAnios } from './anios-lectivos';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { tokenValido } from './seguridad/tokens';

// Historial de cambios de notas y bloqueo al cerrar el trimestre (T1126-M, RNF-09, RN-18) contra ms-academico real
// y PostgreSQL de Testcontainers.

const anio = reservarAnios()();
const sufijo = (): string => randomUUID().replace(/-/g, '').slice(0, 8);
const fecha = (texto: string): Date => new Date(`${texto}T00:00:00Z`);

let real: AplicacionReal;
let prisma: PrismaService;
const ids = {
  docente: randomUUID(),
  otroDocente: randomUUID(),
  estudiante: randomUUID(),
  asignacion: randomUUID(),
  matricula: randomUUID(),
  periodo1: randomUUID(),
  periodo2: randomUUID(),
};
const cuentas = { docente: randomUUID(), otroDocente: randomUUID(), estudiante: randomUUID(), admin: randomUUID() };

const como = (roles: string[], sub?: string): string => `Bearer ${tokenValido(roles, sub ? { sub } : {})}`;
const docente = (): string => como(['DOCENTE'], cuentas.docente);
const admin = (): string => como(['ADMIN'], cuentas.admin);

const cuerpo = (cambios: Record<string, unknown> = {}): Record<string, unknown> => ({
  asignacionId: ids.asignacion,
  matriculaId: ids.matricula,
  trimestre: 1,
  aportesBloque1: [8, 9, 8.5, 8.5, 9],
  aportesBloque2: [8, 8, 9, 8, 9],
  refuerzo: null,
  notaProyecto: 9,
  notaExamen: 8.5,
  version: 0,
  ...cambios,
});
const guardar = (datos: Record<string, unknown>, token = docente()): request.Test =>
  request(real.servidor()).put('/calificaciones').set('Authorization', token).send(datos);
const historial = (calificacionId: string, token = docente()): request.Test =>
  request(real.servidor()).get(`/auditoria?entidad=CALIFICACION&entidadId=${calificacionId}`).set('Authorization', token);

async function persona(id: string, usuarioId: string, tipo: 'DOCENTE' | 'ESTUDIANTE'): Promise<void> {
  await prisma.persona.create({ data: { id, usuarioId, tipo, cedula: `97${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, nombres: 'Prueba', apellidos: 'Ficticia' } });
}

beforeAll(async () => {
  real = await crearAplicacionReal();
  prisma = real.app.get(PrismaService);

  const anioLectivoId = randomUUID();
  await prisma.anioLectivo.create({ data: { id: anioLectivoId, nombre: `${anio}-${anio + 1}`, fechaInicio: fecha(`${anio}-09-01`), fechaFin: fecha(`${anio + 1}-07-01`) } });
  await prisma.periodo.create({ data: { id: ids.periodo1, anioLectivoId, numero: 1, cerrado: false, fechaInicio: fecha(`${anio}-10-01`), fechaFin: fecha(`${anio}-10-28`) } });
  await prisma.periodo.create({ data: { id: ids.periodo2, anioLectivoId, numero: 2, cerrado: false, fechaInicio: fecha(`${anio + 1}-01-01`), fechaFin: fecha(`${anio + 1}-01-28`) } });
  const curso = randomUUID();
  await prisma.curso.create({ data: { id: curso, anioLectivoId, nivel: '7mo EGB', paralelo: 'A' } });
  const materia = randomUUID();
  await prisma.materia.create({ data: { id: materia, codigo: `H${sufijo()}`.toUpperCase(), nombre: 'Historia' } });
  await persona(ids.docente, cuentas.docente, 'DOCENTE');
  await persona(ids.otroDocente, cuentas.otroDocente, 'DOCENTE');
  await persona(ids.estudiante, cuentas.estudiante, 'ESTUDIANTE');
  await prisma.asignacion.create({ data: { id: ids.asignacion, docenteId: ids.docente, materiaId: materia, cursoId: curso } });
  await prisma.matricula.create({ data: { id: ids.matricula, estudianteId: ids.estudiante, cursoId: curso, codigoMatricula: `C-${sufijo()}` } });
});

afterAll(async () => {
  await real?.cerrar();
});

describe('historial de notas (RNF-09)', () => {
  let calificacionId: string;

  it('crear una nota deja un registro CREATE con el valor nuevo', async () => {
    const respuesta = await guardar(cuerpo()).expect(200);
    calificacionId = respuesta.body.id;
    const registros = (await historial(calificacionId).expect(200)).body;
    expect(registros).toHaveLength(1);
    expect(registros[0]).toMatchObject({ entidad: 'CALIFICACION', accion: 'CREATE', valorAnterior: null, usuarioId: cuentas.docente });
    expect(registros[0].valorNuevo).toMatchObject({ notaFinal: respuesta.body.notaFinal, cualitativo: respuesta.body.cualitativo });
  });

  it('cambiar la nota deja un UPDATE con el valor anterior y el nuevo', async () => {
    await guardar(cuerpo({ notaExamen: 4, version: 1 })).expect(200);
    const registros = (await historial(calificacionId).expect(200)).body;
    expect(registros).toHaveLength(2);
    expect(registros[1]).toMatchObject({ accion: 'UPDATE' });
    expect(registros[1].valorAnterior.notaExamen).toBe(8.5);
    expect(registros[1].valorNuevo.notaExamen).toBe(4);
  });

  it('guardar sin cambios no añade registro', async () => {
    const actual = await prisma.calificacion.findUniqueOrThrow({ where: { id: calificacionId } });
    await guardar(cuerpo({ notaExamen: 4, version: actual.version })).expect(200);
    expect((await historial(calificacionId)).body).toHaveLength(2);
  });

  it('el historial no se puede modificar ni borrar desde la base de datos', async () => {
    const [registro] = await prisma.auditoria.findMany({ where: { registroId: calificacionId }, take: 1 });
    await expect(prisma.auditoria.update({ where: { id: registro.id }, data: { accion: 'X' } })).rejects.toThrow();
    await expect(prisma.auditoria.delete({ where: { id: registro.id } })).rejects.toThrow();
  });

  it('el docente ajeno y el estudiante no ven el historial; el administrador sí', async () => {
    await historial(calificacionId, como(['DOCENTE'], cuentas.otroDocente)).expect(403);
    await historial(calificacionId, como(['ESTUDIANTE'], cuentas.estudiante)).expect(403);
    await historial(calificacionId, admin()).expect(200);
  });
});

// Los parámetros son globales en la base compartida de pruebas: no se cambian aquí (lo cubre la suite de parámetros).
describe('cierre de trimestre (RN-18)', () => {
  it('cerrar el trimestre bloquea sus notas, deja el cierre en el historial y solo lo ve el administrador', async () => {
    await request(real.servidor()).post(`/periodos/${ids.periodo1}/cerrar`).set('Authorization', docente()).expect(403);
    const cerrado = await request(real.servidor()).post(`/periodos/${ids.periodo1}/cerrar`).set('Authorization', admin()).expect(200);
    expect(cerrado.body).toMatchObject({ id: ids.periodo1, cerrado: true });

    await guardar(cuerpo({ notaExamen: 9, version: 2 })).expect(409);

    const registrosPeriodo = await request(real.servidor()).get(`/auditoria?entidad=PERIODO&entidadId=${ids.periodo1}`).set('Authorization', admin()).expect(200);
    expect(registrosPeriodo.body).toEqual([expect.objectContaining({ entidad: 'PERIODO', accion: 'UPDATE', valorNuevo: { cerrado: true } })]);
    await request(real.servidor()).get(`/auditoria?entidad=PERIODO&entidadId=${ids.periodo1}`).set('Authorization', docente()).expect(403);
  });

  it('cerrar un trimestre ya cerrado no cambia nada; uno inexistente responde 404', async () => {
    await request(real.servidor()).post(`/periodos/${ids.periodo1}/cerrar`).set('Authorization', admin()).expect(200);
    const registros = await prisma.auditoria.count({ where: { entidad: 'PERIODO', registroId: ids.periodo1 } });
    expect(registros).toBe(1);
    await request(real.servidor()).post(`/periodos/${randomUUID()}/cerrar`).set('Authorization', admin()).expect(404);
  });
});
