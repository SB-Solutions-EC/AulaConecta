import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request, { Response } from 'supertest';
import { validarLibroExcel } from '../../src/importacion/libro-excel';
import { extraer, leerDirectorio } from '../../src/importacion/zip';
import { cedulaFicticia } from './datos-ficticios';
import { Cuerpo } from './endpoints-academicos';
import { tokensRechazados, tokenValido } from './tokens';
import { ActorCalificaciones, construirMundoCalificaciones, MundoCalificaciones } from './verificar-calificaciones';
import { esperarRechazo, ObtenerServidor } from './verificar-endpoint';

// Suite de exportación segura de notas a Excel (T1203-A; RF-26, amenazas T-04 e I-06).
//  1. El archivo: es un .xlsx real que pasa los mismos controles que exigimos a uno subido (T1112-A), sin fórmulas,
//     macros, vínculos externos, conexiones, hipervínculos ni DTD; las notas son números, no texto; todo texto que
//     parezca fórmula queda como texto literal; las filas sin nota dicen INCOMPLETA; no lleva ninguna cédula completa.
//  2. La respuesta: se descarga como adjunto con un nombre de archivo seguro y no se guarda en cachés (no-store).
//  3. El contenido: solo las notas de esa materia, ese curso y ese trimestre.
//  4. Quién exporta: el docente de la asignación y el administrador; 403 idéntico para los demás y 401 sin token válido.
//  5. La primera barrera: un nombre o apellido que empiece como fórmula no se puede registrar (400).
// Se aplica igual a la implementación de referencia y a los endpoints reales (T1203-M).

const ADMIN = `Bearer ${tokenValido(['ADMIN'])}`;
const SECRETARIA = `Bearer ${tokenValido(['SECRETARIA'])}`;
const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Textos que una hoja de cálculo podría ejecutar como fórmula (OWASP). */
export const NOMBRES_FORMULA = ['=1+1', '+1+1', '-1+1', '@SUM(1+1)', "=cmd|' /C calc'!A0", '=HYPERLINK("http://evil.ejemplo.test","x")', '\t=1+1', '＝1+1'];

export interface MundoExportacion extends MundoCalificaciones {
  /** Notas finales que calculó el servidor para A1 en el trimestre 1 (las que deben salir). */
  notasA1: number[];
  /** Notas de otra materia (A2) y de otro curso (B1): no deben salir en la exportación de A1. */
  notasAjenas: number[];
}

function enviar(servidor: Server, metodo: 'get' | 'post' | 'put', ruta: string, token: string | undefined, cuerpo?: object): Promise<Response> {
  let peticion = request(servidor)[metodo](ruta);
  if (token !== undefined) {
    peticion = peticion.set('Authorization', token);
  }
  return Promise.resolve(cuerpo === undefined ? peticion : peticion.send(cuerpo));
}

/** Aportes que dan una nota final poco común, para reconocerla en el archivo. */
// Redondeadas a 2 decimales: 8.13 + 0.3 da 8.430000000000001 y el servidor lo rechaza
const dos = (nota: number): number => Number(nota.toFixed(2));
const aportes = (base: number): object => ({ aportesBloque1: [base, dos(base + 0.1)], aportesBloque2: [dos(base + 0.2), base], refuerzo: null, notaProyecto: dos(base + 0.3), notaExamen: dos(base - 0.1) });

export async function construirMundoExportacion(servidor: Server): Promise<MundoExportacion> {
  const base = await construirMundoCalificaciones(servidor, 2);
  const calificar = async (docente: ActorCalificaciones, asignacionId: string, matriculaId: string, desde: number): Promise<number> => {
    const respuesta = await enviar(servidor, 'put', '/calificaciones', docente.token, { asignacionId, matriculaId, trimestre: 1, ...aportes(desde), version: 0 });
    if (![200, 201].includes(respuesta.status)) {
      throw new Error(`No se pudo preparar la nota: HTTP ${respuesta.status} ${respuesta.text.slice(0, 300)}`);
    }
    return Number((respuesta.body as Cuerpo).notaFinal);
  };
  // En A1, trimestre 1: dos estudiantes con nota; el segundo de la hoja queda sin nota (INCOMPLETA)
  const notasA1 = [await calificar(base.docenteMateria, base.asignacionA1, base.matriculasHoja[0], 8.13), await calificar(base.docenteMateria, base.asignacionA1, base.matriculaControl, 9.61)];
  const notasAjenas = [
    await calificar(base.docenteOtraMateria, base.asignacionA2, base.matriculaControl, 6.47),
    await calificar(base.docenteOtroCurso, base.asignacionB1, base.matriculaOtroCurso, 7.29),
  ];
  return { ...base, notasA1, notasAjenas };
}

/** Partes del .xlsx, ya descomprimidas. */
function partesDe(libro: Buffer): Map<string, string> {
  return new Map(leerDirectorio(libro, 100).map((e) => [e.nombre, extraer(libro, e, 20_000_000).toString('utf8')]));
}

function binario(respuesta: request.Response, listo: (error: Error | null, cuerpo: Buffer) => void): void {
  const trozos: Buffer[] = [];
  respuesta.on('data', (trozo: Buffer) => trozos.push(trozo));
  respuesta.on('end', () => listo(null, Buffer.concat(trozos)));
}

/** `conBarrera`: incluir aquí la barrera de entrada (la suite de los endpoints reales la corre aparte). */
export function verificarExportacion(obtener: ObtenerServidor, mundo: () => MundoExportacion, conBarrera = true): void {
  const ruta = (asignacionId: string, trimestre: unknown = 1): string => `/calificaciones/exportar?asignacionId=${asignacionId}&trimestre=${String(trimestre)}`;
  const exportar = (token: string | undefined, asignacionId = mundo().asignacionA1, trimestre: unknown = 1): Promise<Response> => {
    let peticion = request(obtener()).get(ruta(asignacionId, trimestre)).buffer(true).parse(binario);
    if (token !== undefined) {
      peticion = peticion.set('Authorization', token);
    }
    return Promise.resolve(peticion);
  };

  describe('Exportación segura de notas a Excel (RF-26, T-04, I-06)', () => {
    let archivo: Buffer;
    let partes: Map<string, string>;
    let respuesta: Response;

    beforeAll(async () => {
      respuesta = await exportar(mundo().docenteMateria.token);
      archivo = respuesta.body as Buffer;
      partes = respuesta.status === 200 ? partesDe(archivo) : new Map();
    });

    describe('el archivo', () => {
      it('el docente de la asignación lo descarga como .xlsx adjunto, con un nombre de archivo seguro y sin caché', () => {
        expect(respuesta.status, respuesta.text?.slice(0, 300)).toBe(200);
        expect(respuesta.headers['content-type']).toContain(MIME_XLSX);
        expect(respuesta.headers['content-disposition']).toMatch(/^attachment; filename="[A-Za-z0-9.-]+\.xlsx"$/);
        expect(respuesta.headers['cache-control']).toContain('no-store');
      });

      it('pasa los mismos controles que exigimos a un Excel subido (T1112-A): xlsx real, sin macros, vínculos, fórmulas ni DTD', () => {
        expect(() => validarLibroExcel({ originalname: 'notas.xlsx', mimetype: MIME_XLSX, size: archivo.length, buffer: archivo })).not.toThrow();
      });

      it('no tiene fórmulas, macros, vínculos externos, conexiones de datos ni hipervínculos', () => {
        const nombres = [...partes.keys()].join('\n');
        // Sin los textos de las celdas: un texto puede decir «HYPERLINK» sin ser un hipervínculo
        const estructura = [...partes.values()].join('\n').replace(/<(\w+:)?t\b[^>]*>[^<]*<\/(\w+:)?t>/g, '');

        expect(nombres).not.toMatch(/vbaProject|externalLinks|connections|queryTables|activeX|embeddings/i);
        expect(estructura).not.toMatch(/<(\w+:)?f[\s>/]/);
        expect(estructura).not.toMatch(/hyperlink|ddeLink|oleLink|<!DOCTYPE|<!ENTITY/i);
      });

      it('las notas de la materia son números, no texto', () => {
        const numeros = [...[...partes.values()].join('').matchAll(/<(?:\w+:)?c\b(?:(?!t="(?:s|inlineStr|str)")[^>])*><(?:\w+:)?v>([-\d.E]+)<\/(?:\w+:)?v>/g)].map((m) => Number(m[1]));

        for (const nota of mundo().notasA1) {
          expect(numeros, `la nota ${nota} debe estar como número`).toContain(nota);
        }
      });

      it('todo texto que parece fórmula queda como texto literal', () => {
        const hojas = [...partes].filter(([nombre]) => /^xl\/worksheets\//.test(nombre)).map(([, xml]) => xml).join('');
        const textos = [...hojas.matchAll(/<(?:\w+:)?c\b([^>]*)>(?:(?!<\/(?:\w+:)?c>).)*?<(?:\w+:)?t\b[^>]*>([^<]*)<\/(?:\w+:)?t>/gs)];
        const peligrosos = textos.filter((m) => /^\s*[=+\-@＝＋－＠]|^[\t\r\n]/.test(m[2].replace(/&#x?\w+;/g, ' ')));

        for (const [, atributos, texto] of peligrosos) {
          // quotePrefix (estilo) o apóstrofo al inicio
          expect(/\ss="\d+"/.test(atributos) || texto.startsWith("'"), `«${texto}» parece fórmula`).toBe(true);
        }
      });

      it('las filas sin nota final dicen INCOMPLETA (excepción de RF-26)', () => {
        expect([...partes.values()].join('')).toMatch(/>INCOMPLETA</);
      });

      it('no lleva ninguna cédula completa (I-06)', () => {
        const textoPlano = [...partes.values()].join('\n');

        expect(textoPlano).not.toMatch(/(?<!\d)\d{10}(?!\d)/);
      });
    });

    describe('el contenido', () => {
      it('no incluye las notas de otra materia ni de otro curso', () => {
        const numeros = [...[...partes.values()].join('').matchAll(/<(?:\w+:)?v>([-\d.E]+)<\/(?:\w+:)?v>/g)].map((m) => Number(m[1]));

        for (const nota of mundo().notasAjenas) {
          expect(numeros, `la nota ${nota} no es de esta asignación`).not.toContain(nota);
        }
      });

      it('el administrador también puede exportar', async () => {
        const deAdmin = await exportar(ADMIN);

        expect(deAdmin.status).toBe(200);
        expect(deAdmin.headers['content-type']).toContain(MIME_XLSX);
      });
    });

    describe('quién exporta', () => {
      const ajenos: [string, (m: MundoExportacion) => string][] = [
        ['el docente de otra materia del mismo curso', (m) => m.docenteOtraMateria.token],
        ['el docente de la misma materia en otro curso', (m) => m.docenteOtroCurso.token],
        ['la secretaría (RN-17: sin acceso a notas)', () => SECRETARIA],
        ['un estudiante del curso', (m) => m.estudianteControl.token],
        ['un representante', (m) => m.representanteControl.token],
        ['un docente sin persona registrada', () => `Bearer ${tokenValido(['DOCENTE'], { sub: randomUUID() })}`],
        ['el docente de la asignación si aún no cambia su clave temporal', (m) => `Bearer ${tokenValido(['DOCENTE'], { sub: m.docenteMateria.usuarioId, debe_cambiar_clave: true })}`],
      ];
      for (const [quien, token] of ajenos) {
        it(`403 · ${quien}`, async () => {
          const r = await enviar(obtener(), 'get', ruta(mundo().asignacionA1), token(mundo()));

          esperarRechazo(r, [403]);
          expect(r.headers['content-type']).not.toContain(MIME_XLSX);
        });
      }

      it('403 · idéntico para una asignación ajena y una inventada', async () => {
        const m = mundo();
        const ajena = await enviar(obtener(), 'get', ruta(m.asignacionA2), m.docenteMateria.token);
        const inventada = await enviar(obtener(), 'get', ruta(randomUUID()), m.docenteMateria.token);

        esperarRechazo(ajena, [403]);
        esperarRechazo(inventada, [403]);
        expect({ codigo: ajena.body.codigo, mensaje: ajena.body.mensaje }).toEqual({ codigo: inventada.body.codigo, mensaje: inventada.body.mensaje });
      });

      for (const token of tokensRechazados()) {
        it(`401 con token ${token.nombre}`, async () => {
          esperarRechazo(await enviar(obtener(), 'get', ruta(mundo().asignacionA1), token.cabecera), [401]);
        });
      }

      const invalidas: [string, (m: MundoExportacion) => string][] = [
        ['falta la asignación', () => '/calificaciones/exportar?trimestre=1'],
        ['falta el trimestre', (m) => `/calificaciones/exportar?asignacionId=${m.asignacionA1}`],
        ['la asignación no es un identificador', () => ruta(encodeURIComponent("1' OR '1'='1"))],
        ['el trimestre es 4', (m) => ruta(m.asignacionA1, 4)],
      ];
      for (const [problema, consulta] of invalidas) {
        it(`400 si ${problema}`, async () => {
          esperarRechazo(await enviar(obtener(), 'get', consulta(mundo()), mundo().docenteMateria.token), [400]);
        });
      }
    });

    if (conBarrera) {
      verificarPrimeraBarrera(obtener);
    }
  });
}

/** La primera barrera (entrada): un nombre o apellido que empiece como fórmula no se puede registrar. */
export function verificarPrimeraBarrera(obtener: ObtenerServidor): void {
  describe('la primera barrera: no se puede registrar un nombre que empiece como fórmula', () => {
    for (const campo of ['nombres', 'apellidos'] as const) {
      for (const texto of NOMBRES_FORMULA) {
        it(`400 · ${campo} ${JSON.stringify(texto)}`, async () => {
          const cuerpo = { id: randomUUID(), tipo: 'ESTUDIANTE', nombres: 'Ana', apellidos: 'Pérez', cedula: cedulaFicticia(), [campo]: texto };

          esperarRechazo(await enviar(obtener(), 'post', '/personas', ADMIN, cuerpo), [400], texto);
        });
      }
    }
  });
}
