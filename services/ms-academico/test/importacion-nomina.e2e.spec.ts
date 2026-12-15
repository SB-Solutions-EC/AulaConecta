import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/base-datos/prisma.service';
import { AplicacionReal, crearAplicacionReal } from './seguridad/aplicacion-real';
import { MIME_XLSX } from '../src/importacion/limites';
import { crearLibro, ENCABEZADO, hojaXml } from './seguridad/archivos-excel';
import { cedulaFicticia, palabraFicticia } from './seguridad/datos-ficticios';
import { tokenValido } from './seguridad/tokens';

// Importador de la nómina en Excel (RF-04, T1112-M) contra ms-academico real y PostgreSQL de Testcontainers.
// ms-identidad se reemplaza por IdentidadFalsa: se revisa que cada fila pide su cuenta sin la cédula (CR-02).

// Años 9600 a 9697: no se cruzan con las otras pruebas que crean años lectivos en la misma base
const anio = 9600 + Math.floor(Math.random() * 98);
const fecha = (texto: string): Date => new Date(`${texto}T00:00:00Z`);

let real: AplicacionReal;
let prisma: PrismaService;
let cursoId: string;
const ADMIN = `Bearer ${tokenValido(['ADMIN'])}`;
const SECRETARIA = `Bearer ${tokenValido(['SECRETARIA'])}`;
const DOCENTE = `Bearer ${tokenValido(['DOCENTE'])}`;

/** Libro .xlsx con encabezado y las filas dadas (cédula, nombres, apellidos). */
const libro = (filas: string[][]): Buffer => crearLibro({ hojas: [hojaXml([ENCABEZADO, ...filas])] });

const importar = (archivo: Buffer, token = SECRETARIA, curso = cursoId): request.Test =>
  request(real.servidor())
    .post('/matriculas/importar')
    .set('Authorization', token)
    .field('cursoId', curso)
    .attach('archivo', archivo, { filename: 'nomina.xlsx', contentType: MIME_XLSX });

beforeAll(async () => {
  real = await crearAplicacionReal();
  prisma = real.app.get(PrismaService);
  const anioLectivoId = randomUUID();
  cursoId = randomUUID();
  await prisma.anioLectivo.create({ data: { id: anioLectivoId, nombre: `${anio}-${anio + 1}`, fechaInicio: fecha(`${anio}-09-01`), fechaFin: fecha(`${anio + 1}-07-01`) } });
  await prisma.curso.create({ data: { id: cursoId, anioLectivoId, nivel: '8vo EGB', paralelo: 'A' } });
});

afterAll(async () => {
  await real?.cerrar();
});

describe('POST /matriculas/importar', () => {
  it('importa cada fila: crea la cuenta, registra al estudiante, lo matricula y devuelve la clave temporal', async () => {
    const cedulas = [cedulaFicticia(), cedulaFicticia()];
    const respuesta = await importar(libro([
      [cedulas[0], palabraFicticia(), palabraFicticia()],
      [cedulas[1], palabraFicticia(), palabraFicticia()],
    ]));

    expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
    expect(respuesta.body).toMatchObject({ totalFilas: 2, importados: 2, errores: [] });
    expect(respuesta.body.credenciales).toHaveLength(2);
    expect(respuesta.body.credenciales[0]).toMatchObject({ fila: 2, nombreUsuario: expect.any(String), claveTemporal: expect.any(String) });
    // La cédula nunca vuelve en la respuesta ni se envía a ms-identidad
    expect(respuesta.text).not.toContain(cedulas[0]);
    expect(JSON.stringify(real.identidad.recibidas.slice(-2))).not.toContain(cedulas[0]);

    const matriculas = await prisma.matricula.count({ where: { cursoId } });
    expect(matriculas).toBeGreaterThanOrEqual(2);
  });

  it('una fila mala no detiene a las demás: se reporta con su número y el resto se importa', async () => {
    const buena = cedulaFicticia();
    const respuesta = await importar(libro([
      ['0000000000', palabraFicticia(), palabraFicticia()],
      [buena, palabraFicticia(), palabraFicticia()],
      ['', palabraFicticia(), palabraFicticia()],
    ]));

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.importados).toBe(1);
    expect(respuesta.body.errores.map((e: { fila: number }) => e.fila)).toEqual([2, 4]);
    expect(respuesta.body.errores[0].mensaje).toMatch(/cédula/i);
    expect(respuesta.text).not.toContain(buena);
  });

  it('la misma cédula dos veces en el archivo: la segunda es un error de la fila', async () => {
    const repetida = cedulaFicticia();
    const respuesta = await importar(libro([
      [repetida, palabraFicticia(), palabraFicticia()],
      [repetida, palabraFicticia(), palabraFicticia()],
    ]));

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.importados).toBe(1);
    expect(respuesta.body.errores).toEqual([expect.objectContaining({ fila: 3, mensaje: expect.stringMatching(/repite/) })]);
  });

  it('una cédula que ya está registrada en el colegio es un error de la fila, no un 500', async () => {
    const existente = cedulaFicticia();
    await importar(libro([[existente, palabraFicticia(), palabraFicticia()]]));
    const respuesta = await importar(libro([[existente, palabraFicticia(), palabraFicticia()]]));

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.importados).toBe(0);
    expect(respuesta.body.errores[0].fila).toBe(2);
  });

  it('400 si el curso no existe', async () => {
    const respuesta = await importar(libro([[cedulaFicticia(), palabraFicticia(), palabraFicticia()]]), SECRETARIA, randomUUID());
    expect(respuesta.status).toBe(400);
    expect(respuesta.body.codigo).toBe('DATOS_INVALIDOS');
  });

  it('403 si un docente intenta importar', async () => {
    const respuesta = await importar(libro([[cedulaFicticia(), palabraFicticia(), palabraFicticia()]]), DOCENTE);
    expect(respuesta.status).toBe(403);
  });
});
