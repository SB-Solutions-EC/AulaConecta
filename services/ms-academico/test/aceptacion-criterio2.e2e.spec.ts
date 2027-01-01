import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import request from 'supertest';
import { PrismaService } from '../src/base-datos/prisma.service';
import { leerLibroCalificaciones } from '../src/calificaciones/libro-calificaciones';
import { LibroValidado } from '../src/importacion/libro-excel';
import { MIME_XLSX } from '../src/importacion/limites';
import { reservarAnios } from './anios-lectivos';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { cedulaFicticia, palabraFicticia } from './seguridad/datos-ficticios';
import { tokenValido } from './seguridad/tokens';

// Criterio de aceptación 2 del SRS (T0111-M): las notas de 9no EGB "A" cargadas desde la hoja oficial dan los
// mismos resultados. El libro real no va al repositorio: LIBRO_CRITERIO2 apunta a una copia local CON LOS
// NOMBRES REEMPLAZADOS (docs/seguridad/datos_sensibles.md §3). Sin esa variable la prueba se omite.

const ruta = process.env.LIBRO_CRITERIO2;
const HOJA_9NO = 'ANOVENO';

const ESTANDAR: Record<string, string> = { A: 'DA', B: 'AA', C: 'PA', D: 'NA', E: 'NA' };
const distribucion = (letras: string[]): Record<string, number> =>
  letras.reduce<Record<string, number>>((total, letra) => ({ ...total, [ESTANDAR[letra[0]]]: (total[ESTANDAR[letra[0]]] ?? 0) + 1 }), {});

describe.skipIf(!ruta || !existsSync(ruta))('Criterio de aceptación 2: hoja oficial importada por la API', () => {
  const anio = reservarAnios()();
  const fecha = (texto: string): Date => new Date(`${texto}T00:00:00Z`);
  const cuentaDocente = randomUUID();
  const docente = `Bearer ${tokenValido(['DOCENTE'], { sub: cuentaDocente })}`;
  const asignacionId = randomUUID();
  let real: AplicacionReal;
  let contenido: Buffer;

  beforeAll(async () => {
    contenido = readFileSync(ruta!);
    real = await crearAplicacionReal();
    const prisma = real.app.get(PrismaService);
    const anioLectivoId = randomUUID();
    const cursoId = randomUUID();
    const materiaId = randomUUID();
    const docenteId = randomUUID();
    await prisma.anioLectivo.create({ data: { id: anioLectivoId, nombre: `${anio}-${anio + 1}`, fechaInicio: fecha(`${anio}-09-01`), fechaFin: fecha(`${anio + 1}-07-01`) } });
    await prisma.periodo.create({ data: { id: randomUUID(), anioLectivoId, numero: 1, fechaInicio: fecha(`${anio}-09-01`), fechaFin: fecha(`${anio}-11-30`) } });
    await prisma.curso.create({ data: { id: cursoId, anioLectivoId, nivel: '9no EGB', paralelo: 'A' } });
    await prisma.materia.create({ data: { id: materiaId, codigo: `M${randomUUID().slice(0, 8)}`.toUpperCase(), nombre: `Materia ${palabraFicticia()}` } });
    await prisma.persona.create({ data: { id: docenteId, tipo: 'DOCENTE', usuarioId: cuentaDocente, cedula: cedulaFicticia(), nombres: 'Docente', apellidos: 'Inventado' } });
    await prisma.asignacion.create({ data: { id: asignacionId, docenteId, materiaId, cursoId } });
    for (const { nombre } of leerLibroCalificaciones({ contenido } as LibroValidado, HOJA_9NO).filas) {
      const [apellidos, nombres] = nombre.split(' ');
      const estudianteId = randomUUID();
      await prisma.persona.create({ data: { id: estudianteId, tipo: 'ESTUDIANTE', cedula: cedulaFicticia(), nombres, apellidos } });
      await prisma.matricula.create({ data: { id: randomUUID(), estudianteId, cursoId, codigoMatricula: `C-${randomUUID().slice(0, 8)}` } });
    }
  });

  afterAll(async () => {
    await real?.cerrar();
  });

  it('da la misma nota final y distribución DA/AA/PA/NA que el libro', async () => {
    const { body } = await request(real.servidor())
      .post('/calificaciones/importar')
      .set('Authorization', docente)
      .field('asignacionId', asignacionId)
      .field('trimestre', '1')
      .field('hoja', HOJA_9NO)
      .attach('archivo', contenido, { filename: 'notas.xlsx', contentType: MIME_XLSX })
      .expect(200);

    expect(body.errores).toEqual([]);
    expect(body.importados).toBe(30);

    // Se leen de vuelta, como las vería el docente en su libreta
    const guardadas = await request(real.servidor()).get(`/calificaciones?asignacionId=${asignacionId}`).set('Authorization', docente).expect(200);
    const notas = guardadas.body as { notaFinal: number; cualitativo: string }[];
    const libro = (body.filas as { notaLibro: number }[]).map((f) => f.notaLibro);
    const ordenadas = (valores: number[]): number[] => [...valores].sort((a, b) => a - b);
    expect(ordenadas(notas.map((n) => n.notaFinal))).toEqual(ordenadas(libro));
    // Escala del libro: A desde 9, B desde 7, C sobre 4
    const letra = (nota: number): string => (nota >= 9 ? 'A' : nota >= 7 ? 'B' : nota > 4 ? 'C' : 'D');
    expect(distribucion(notas.map((n) => n.cualitativo))).toEqual(distribucion(libro.map(letra)));
  });
});
