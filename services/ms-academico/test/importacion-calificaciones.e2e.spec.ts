import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/base-datos/prisma.service';
import { calcularCalificacionInmediata } from '../src/generado/calculo-notas';
import { MIME_XLSX } from '../src/importacion/limites';
import { reservarAnios } from './anios-lectivos';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { crearLibro } from './seguridad/archivos-excel';
import { cedulaFicticia, palabraFicticia } from './seguridad/datos-ficticios';
import { tokenValido } from './seguridad/tokens';

// Importación del libro oficial de calificaciones (RF-27, T0111-M). Los libros se arman al ejecutar, con el
// formato del colegio y nombres inventados: encabezados en las filas 4 a 6 y un estudiante por fila desde la 7.

const anio = reservarAnios()();
const fecha = (texto: string): Date => new Date(`${texto}T00:00:00Z`);
const cuentaDocente = randomUUID();
const docente = `Bearer ${tokenValido(['DOCENTE'], { sub: cuentaDocente })}`;
const asignacionId = randomUUID();
const periodoCerrado = randomUUID();

/** Celdas de una fila: texto, número o fórmula con su valor ya calculado. */
type Celda = string | number | { formula: string; valor: number };
type Fila = Record<string, Celda>;

function celdaXml(referencia: string, celda: Celda): string {
  if (typeof celda === 'string') {
    return `<c r="${referencia}" t="inlineStr"><is><t>${celda}</t></is></c>`;
  }
  return typeof celda === 'number' ? `<c r="${referencia}"><v>${celda}</v></c>` : `<c r="${referencia}"><f>${celda.formula}</f><v>${celda.valor}</v></c>`;
}

function hoja(estudiantes: Fila[]): string {
  const filas: [number, Fila][] = [
    [5, { C: 'ACTIVIDADES INDIVIDUALES', I: 'ACTIVIDADES GRUPALES' }],
    [6, { A: 'N°', B: 'NÓMINA' }],
    ...estudiantes.map((f, i): [number, Fila] => [7 + i, f]),
    // Tabla de resumen bajo la lista, como en el libro real: no es un estudiante
    [20, { C: 25.5, D: 3 }],
  ];
  const cuerpo = filas
    .map(([n, celdas]) => `<row r="${n}">${Object.entries(celdas).map(([c, v]) => celdaXml(`${c}${n}`, v)).join('')}</row>`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${cuerpo}</sheetData></worksheet>`;
}

const notas = { aportesBloque1: [9, 8.5], aportesBloque2: [7, 10], notaProyecto: 9, notaExamen: 8 };
const esperado = calcularCalificacionInmediata({ ...notas, refuerzo: null });
const estudiante = (numero: number, nombre: string, extra: Fila = {}): Fila => ({
  A: numero, B: nombre, C: 9, D: 8.5, H: { formula: 'AVERAGE(C7:G7)', valor: 8.75 }, I: 7, J: 10, S: 9, U: 8,
  W: { formula: 'SUM(R7,T7,V7)', valor: esperado.notaFinal! }, ...extra,
});

const LIBRO_NOTAS = (filas: Fila[]): Buffer => crearLibro({ hojas: [hoja(filas), hoja([estudiante(1, 'Otro Curso')])] });

let real: AplicacionReal;
let prisma: PrismaService;
const matriculas = new Map<string, string>();

const enviar = (archivo: Buffer, campos: Record<string, string> = {}, token = docente) => {
  const peticion = request(real.servidor()).post('/calificaciones/importar').set('Authorization', token);
  for (const [campo, valor] of Object.entries({ asignacionId, trimestre: '1', ...campos })) {
    peticion.field(campo, valor);
  }
  return peticion.attach('archivo', archivo, { filename: 'notas.xlsx', contentType: MIME_XLSX });
};
const guardadas = () => prisma.calificacion.findMany({ where: { asignacionId }, orderBy: { creadoEn: 'asc' } });

beforeAll(async () => {
  real = await crearAplicacionReal();
  prisma = real.app.get(PrismaService);
  const anioLectivoId = randomUUID();
  const cursoId = randomUUID();
  const materiaId = randomUUID();
  const docenteId = randomUUID();
  await prisma.anioLectivo.create({ data: { id: anioLectivoId, nombre: `${anio}-${anio + 1}`, fechaInicio: fecha(`${anio}-09-01`), fechaFin: fecha(`${anio + 1}-07-01`) } });
  await prisma.periodo.create({ data: { id: randomUUID(), anioLectivoId, numero: 1, fechaInicio: fecha(`${anio}-09-01`), fechaFin: fecha(`${anio}-11-30`) } });
  await prisma.periodo.create({ data: { id: periodoCerrado, anioLectivoId, numero: 2, fechaInicio: fecha(`${anio}-12-01`), fechaFin: fecha(`${anio + 1}-02-28`), cerrado: true } });
  await prisma.curso.create({ data: { id: cursoId, anioLectivoId, nivel: '9no EGB', paralelo: 'A' } });
  await prisma.materia.create({ data: { id: materiaId, codigo: `M${randomUUID().slice(0, 8)}`.toUpperCase(), nombre: `Materia ${palabraFicticia()}` } });
  await prisma.persona.create({ data: { id: docenteId, tipo: 'DOCENTE', usuarioId: cuentaDocente, cedula: cedulaFicticia(), nombres: 'Docente', apellidos: 'Inventado' } });
  await prisma.asignacion.create({ data: { id: asignacionId, docenteId, materiaId, cursoId } });
  for (const [apellidos, nombres] of [['Peña Ficticia', 'José Andrés'], ['Inventada Mora', 'Lucía'], ['Supuesto Vera', 'Marco Iván']]) {
    const estudianteId = randomUUID();
    const matriculaId = randomUUID();
    await prisma.persona.create({ data: { id: estudianteId, tipo: 'ESTUDIANTE', cedula: cedulaFicticia(), nombres, apellidos } });
    await prisma.matricula.create({ data: { id: matriculaId, estudianteId, cursoId, codigoMatricula: `C-${randomUUID().slice(0, 8)}` } });
    matriculas.set(apellidos, matriculaId);
  }
});

afterAll(async () => {
  await real?.cerrar();
});

describe('POST /calificaciones/importar', () => {
  const libro = LIBRO_NOTAS([
    // Sin tildes y en mayúsculas: es el mismo estudiante
    estudiante(1, 'PENA FICTICIA JOSE ANDRES'),
    // Le falta un apellido y el libro trae otra nota final
    estudiante(2, 'Inventada Lucia', { W: { formula: 'SUM(R8,T8,V8)', valor: 1.5 } }),
    estudiante(3, 'Nadie Conocido'),
    estudiante(4, 'Supuesto Vera Marco Ivan', { U: 12 }),
  ]);

  it('con varias hojas y ninguna elegida devuelve sus nombres sin guardar', async () => {
    const respuesta = await enviar(libro).expect(200);
    expect(respuesta.body).toMatchObject({ hojas: ['Hoja1', 'Hoja2'], hoja: null, totalFilas: 0, filas: [] });
  });

  it('la vista previa muestra coincidencias, avisos y errores sin guardar nada', async () => {
    const { body } = await enviar(libro, { hoja: 'Hoja1', soloRevisar: 'true' }).expect(200);
    expect(body).toMatchObject({ totalFilas: 4, importados: 2, actualizados: 0 });
    expect(body.filas[0]).toMatchObject({ estudiante: 'Peña Ficticia José Andrés', notaFinal: esperado.notaFinal, advertencia: null, error: null });
    expect(body.filas[1].advertencia).toContain('no es idéntico');
    expect(body.filas[1].advertencia).toContain('El libro dice 1.5');
    expect(body.errores).toEqual([
      { fila: 9, mensaje: 'No hay un estudiante matriculado en el curso con ese nombre.' },
      { fila: 10, mensaje: 'La celda U10 no es una nota de 0 a 10.' },
    ]);
    expect(await guardadas()).toHaveLength(0);
  });

  it('importa las filas válidas, y al repetir no cambia nada', async () => {
    const primera = await enviar(libro, { hoja: 'Hoja1' }).expect(200);
    expect(primera.body).toMatchObject({ importados: 2, actualizados: 0, sinCambios: 0 });
    const filas = await guardadas();
    expect(filas.map((f) => [f.matriculaId, Number(f.notaFinal), f.version])).toEqual([
      [matriculas.get('Peña Ficticia'), esperado.notaFinal, 1],
      [matriculas.get('Inventada Mora'), esperado.notaFinal, 1],
    ]);

    const segunda = await enviar(libro, { hoja: 'Hoja1' }).expect(200);
    expect(segunda.body).toMatchObject({ importados: 0, actualizados: 0, sinCambios: 2 });
  });

  it('actualiza la nota que cambió en el libro', async () => {
    const { body } = await enviar(LIBRO_NOTAS([estudiante(1, 'Peña Ficticia José Andrés', { U: 10 })]), { hoja: 'Hoja1' }).expect(200);
    expect(body).toMatchObject({ importados: 0, actualizados: 1 });
    expect(body.filas[0].notaAnterior).toBe(esperado.notaFinal);
    const [fila] = await guardadas();
    expect([Number(fila.notaExamen), fila.version]).toEqual([10, 2]);
  });

  it('no importa un promedio escrito a mano sin notas ni dos filas del mismo estudiante', async () => {
    const sinNotas = estudiante(1, 'Supuesto Vera Marco Ivan', { I: '', J: '', N: 9 });
    const { body } = await enviar(LIBRO_NOTAS([sinNotas, estudiante(2, 'Inventada Mora Lucia'), estudiante(3, 'Inventada Mora Lucia')]), { hoja: 'Hoja1' }).expect(200);
    expect(body.errores.map((e: { mensaje: string }) => e.mensaje)).toEqual([
      'El promedio de actividades grupales (N7) no tiene notas que lo respalden.',
      'Hay más de una fila para el mismo estudiante.',
      'Hay más de una fila para el mismo estudiante.',
    ]);
  });

  it('solo el docente de la materia, con el trimestre abierto y el formato oficial', async () => {
    const otro = `Bearer ${tokenValido(['DOCENTE'], { sub: randomUUID() })}`;
    await enviar(libro, { hoja: 'Hoja1' }, otro).expect(403);
    await enviar(libro, { hoja: 'Hoja1' }, `Bearer ${tokenValido(['ADMIN'])}`).expect(403);
    await enviar(libro, { hoja: 'Hoja1', trimestre: '2' }).expect(409);
    await enviar(libro, { hoja: 'No existe' }).expect(400);
    const nomina = await enviar(crearLibro()).expect(400);
    expect(nomina.body.codigo).toBe('FORMATO_NO_RECONOCIDO');
  });
});
