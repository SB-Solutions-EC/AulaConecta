import { randomUUID } from 'node:crypto';
import { CambioPull, ContextoSync, idsDe, Json, lote, MundoSincronizacion, noAplicada, operacion, OperacionSync } from './ayudas-sincronizacion';
import { Entrada, INVALIDOS_POR_TIPO, INYECCIONES_TEXTO, RASTROS_INTERNOS } from './entradas-maliciosas';
import { tokenValido } from './tokens';
import { esperarRechazo } from './verificar-endpoint';

// Categorías de la suite de sincronización sobre lo que envía el cliente: validación de entradas en push,
// parámetros de pull (limit y cursor) y ausencia de fugas en las respuestas (ver verificar-sincronizacion.ts).

const MAXIMO_OPERACIONES = 50;
const LIMITE_MAXIMO = 500;

/** Valores que no son de ningún tipo de los permitidos; se aplican a los campos de enumeración. */
const ENUMERACIONES_INVALIDAS: Entrada[] = [
  { nombre: 'desconocido', valor: 'usuario' },
  { nombre: 'ADMIN', valor: 'ADMIN' },
  { nombre: 'minúsculas', valor: 'create' },
  { nombre: 'con espacio', valor: 'CREATE ' },
  { nombre: 'SQL', valor: "tarea'; DROP TABLE tarea; --" },
  { nombre: '__proto__', valor: '__proto__' },
  { nombre: 'vacío', valor: '' },
  { nombre: 'null', valor: null },
  { nombre: 'número', valor: 1 },
  { nombre: 'arreglo', valor: ['tarea'] },
  { nombre: 'objeto', valor: { $ne: 'tarea' } },
];

const VERSIONES_INVALIDAS: Entrada[] = [
  { nombre: 'negativa', valor: -1 },
  { nombre: 'muy negativa', valor: -2_147_483_648 },
  { nombre: 'decimal', valor: 1.5 },
  { nombre: 'texto "1"', valor: '1' },
  { nombre: 'null', valor: null },
  { nombre: 'booleano', valor: true },
  { nombre: 'arreglo', valor: [1] },
  { nombre: 'objeto', valor: { $gt: 0 } },
  { nombre: 'enorme (1e12)', valor: 1e12 },
  { nombre: 'sobre el máximo entero seguro', valor: Number.MAX_SAFE_INTEGER + 2 },
];

const CAMPOS_CAMBIADOS_INVALIDOS: Entrada[] = [
  { nombre: 'texto en lugar de lista', valor: 'titulo' },
  { nombre: 'null', valor: null },
  { nombre: 'objeto', valor: { titulo: true } },
  { nombre: 'lista con números', valor: [1, 2] },
  { nombre: 'lista con null', valor: [null] },
  { nombre: 'lista con objetos', valor: [{ a: 1 }] },
  { nombre: 'nombre __proto__', valor: ['__proto__'] },
  { nombre: 'nombre constructor.prototype', valor: ['constructor.prototype'] },
  { nombre: 'nombre con SQL', valor: ["titulo'); DROP TABLE tarea; --"] },
  { nombre: 'nombre con byte nulo', valor: ['titu\u0000lo'] },
  { nombre: 'nombre larguísimo', valor: ['a'.repeat(5000)] },
  { nombre: '1000 campos', valor: Array.from({ length: 1000 }, (_, i) => `campo${i}`) },
];

const PAYLOADS_INVALIDOS: Entrada[] = [
  { nombre: 'null', valor: null },
  { nombre: 'texto', valor: 'titulo' },
  { nombre: 'número', valor: 5 },
  { nombre: 'arreglo', valor: [] },
  { nombre: 'objeto vacío (sin asignacionId)', valor: {} },
];

/** Títulos que nunca deben guardarse: se rechazan con 400. */
const TITULOS_INVALIDOS: Entrada[] = [
  { nombre: 'número', valor: 123 },
  { nombre: 'null', valor: null },
  { nombre: 'objeto', valor: { $ne: null } },
  { nombre: 'arreglo', valor: ['a'] },
  { nombre: 'muy largo (10 000 caracteres)', valor: 'a'.repeat(10_000) },
  { nombre: 'byte nulo', valor: 'Tarea\u0000 uno' },
  { nombre: 'salto de línea (CRLF)', valor: 'Tarea\r\nSet-Cookie: x=1' },
  { nombre: 'caracteres de control', valor: 'Tarea\u0007\u001b[31m' },
  { nombre: 'invertir dirección (U+202E)', valor: 'Tarea\u202Egpj.exe' },
];

export function verificarEntradasSincronizacion(ctx: ContextoSync): void {
  verificarValidacionDePush(ctx);
  verificarParametrosDePull(ctx);
  verificarSinFugas(ctx);
}

// ---------------------------------------------------------------------------------------------------------------

function verificarValidacionDePush({ mundo, push, cambioDe }: ContextoSync): void {
  const token = (): string => mundo().docenteMateria.token;
  /** La operación válida con un campo cambiado (o quitado, con undefined). */
  const conCampo = (campo: keyof OperacionSync, valor: unknown): { cuerpo: unknown } => {
    const base = { ...operacion(mundo()) } as Record<string, unknown>;
    if (valor === undefined) {
      delete base[campo];
    } else {
      base[campo] = valor;
    }
    return { cuerpo: lote(base) };
  };
  const rechazado = async (cuerpo: unknown, estados = [400], valor?: unknown): Promise<void> => {
    esperarRechazo(await push(token(), { cuerpo }), estados, valor);
  };

  describe('Validación de entradas en push', () => {
    it('acepta un lote de 50 operaciones, el máximo del contrato (control del límite)', async () => {
      const m = mundo();
      const operaciones = Array.from({ length: MAXIMO_OPERACIONES }, () => operacion(m));
      const respuesta = await push(token(), { cuerpo: lote(...operaciones) });

      expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
      expect((respuesta.body.results as Json[]).every((r) => r.status === 'SYNCED')).toBe(true);
    });

    it('400 con 51 operaciones, y no se aplica ninguna', async () => {
      const m = mundo();
      const operaciones = Array.from({ length: MAXIMO_OPERACIONES + 1 }, () => operacion(m));
      await rechazado(lote(...operaciones));

      expect(await cambioDe(token(), operaciones[0].entityId)).toBeUndefined();
    });

    it('400 o 413 con un lote enorme de 5000 operaciones', async () => {
      const m = mundo();
      await rechazado(lote(...Array.from({ length: 5000 }, () => operacion(m))), [400, 413]);
    });

    const estructuras: [string, unknown][] = [
      ['lote vacío', { operations: [] }],
      ['sin operations', {}],
      ['operations es texto', { operations: 'x' }],
      ['operations es un objeto', { operations: {} }],
      ['operations es null', { operations: null }],
      ['operations con elementos que no son objetos', { operations: [1, 'a', null] }],
      ['deviceId que no es UUID', { operations: [], deviceId: 'no-es-uuid' }],
    ];
    for (const [nombre, cuerpo] of estructuras) {
      it(`400 con ${nombre}`, async () => {
        await rechazado(cuerpo);
      });
    }

    it('400 con un arreglo en lugar de un objeto', async () => {
      await rechazado([operacion(mundo())]);
    });
    it('400 sin cuerpo', async () => {
      esperarRechazo(await push(token()), [400]);
    });

    for (const campo of ['operationId', 'entity', 'entityId', 'operation', 'baseVersion', 'changedFields', 'payload'] as const) {
      it(`400 si falta ${campo}`, async () => {
        const { cuerpo } = conCampo(campo, undefined);
        await rechazado(cuerpo);
      });
    }

    for (const campo of ['operationId', 'entityId'] as const) {
      for (const entrada of INVALIDOS_POR_TIPO.uuid) {
        it(`400 con ${campo} = ${entrada.nombre}`, async () => {
          await rechazado(conCampo(campo, entrada.valor).cuerpo, [400], entrada.valor);
        });
      }
    }
    for (const entrada of INVALIDOS_POR_TIPO.uuid) {
      it(`400 con deviceId = ${entrada.nombre}`, async () => {
        await rechazado({ ...lote(operacion(mundo())), deviceId: entrada.valor }, [400], entrada.valor);
      });
    }
    for (const campo of ['entity', 'operation'] as const) {
      for (const entrada of ENUMERACIONES_INVALIDAS) {
        it(`400 con ${campo} = ${entrada.nombre}`, async () => {
          await rechazado(conCampo(campo, entrada.valor).cuerpo, [400], entrada.valor);
        });
      }
    }
    for (const entrada of VERSIONES_INVALIDAS) {
      it(`400 con baseVersion ${entrada.nombre}`, async () => {
        await rechazado(conCampo('baseVersion', entrada.valor).cuerpo, [400]);
      });
    }
    for (const entrada of CAMPOS_CAMBIADOS_INVALIDOS) {
      it(`400 o 422 con changedFields: ${entrada.nombre}`, async () => {
        await rechazado(conCampo('changedFields', entrada.valor).cuerpo, [400, 422]);
      });
    }
    for (const entrada of PAYLOADS_INVALIDOS) {
      it(`400 con payload ${entrada.nombre}`, async () => {
        await rechazado(conCampo('payload', entrada.valor).cuerpo);
      });
    }
    for (const entrada of INVALIDOS_POR_TIPO.uuid) {
      it(`400 con payload.asignacionId = ${entrada.nombre}`, async () => {
        await rechazado(conCampo('payload', { asignacionId: entrada.valor, titulo: 'Tarea' }).cuerpo, [400], entrada.valor);
      });
    }
    for (const entrada of TITULOS_INVALIDOS) {
      it(`400 con payload.titulo = ${entrada.nombre}`, async () => {
        const payload = { asignacionId: mundo().asignacionA1, titulo: entrada.valor };
        await rechazado(conCampo('payload', payload).cuerpo, [400], entrada.valor);
      });
    }

    it('400 si una operación del lote es inválida: o el lote no se aplica, o solo falla esa operación', async () => {
      const m = mundo();
      const buena = operacion(m);
      const mala = { ...operacion(m), baseVersion: -1 };
      const respuesta = await push(token(), { cuerpo: lote(buena, mala) });

      if (respuesta.status === 200) {
        expect(noAplicada(respuesta, mala.operationId)).toBe(true);
        return;
      }
      esperarRechazo(respuesta, [400]);
      expect(await cambioDe(token(), buena.entityId)).toBeUndefined();
    });

    for (const { nombre, valor } of INYECCIONES_TEXTO) {
      it(`inyección en el título (${nombre}): se rechaza o se guarda literal, sin interpretarse ni romper la tabla`, async () => {
        const m = mundo();
        const inyectada = operacion(m, { payload: { asignacionId: m.asignacionA1, titulo: valor } });
        const respuesta = await push(token(), { cuerpo: lote(inyectada) });

        if (respuesta.status !== 200) {
          esperarRechazo(respuesta, [400], valor);
          return;
        }
        expect(respuesta.body.results[0].status).toBe('SYNCED');
        // Lo guardado es exactamente lo enviado, y la sincronización sigue funcionando
        expect((await cambioDe(token(), inyectada.entityId))?.data.titulo).toBe(valor);
        expect((await push(token(), { cuerpo: lote(operacion(m)) })).status).toBe(200);
      });
    }

    it('un campo que el contrato no define en la operación (userId, version, rol) se rechaza o se ignora', async () => {
      const m = mundo();
      const extra = { ...operacion(m), version: 999, userId: m.docenteOtraMateria.usuarioId, rol: 'ADMIN', eliminado: true };
      const respuesta = await push(token(), { cuerpo: lote(extra) });

      if (respuesta.status !== 200) {
        esperarRechazo(respuesta, [400]);
        return;
      }
      expect(await cambioDe(token(), extra.entityId)).toMatchObject({ serverVersion: 1, operation: 'CREATE' });
      expect(respuesta.text).not.toContain('"rol"');
    });

    it('un campo que el contrato no define en la raíz se rechaza o se ignora', async () => {
      const m = mundo();
      const respuesta = await push(token(), { cuerpo: { ...lote(operacion(m)), rol: 'ADMIN', docenteId: m.docenteOtraMateria.personaId } });

      expect([200, 400]).toContain(respuesta.status);
      if (respuesta.status === 400) {
        esperarRechazo(respuesta, [400]);
      }
    });

    for (const clave of ['__proto__', 'constructor']) {
      for (const lugar of ['la raíz', 'la operación', 'el payload'] as const) {
        it(`${clave} en ${lugar} no contamina el prototipo de los objetos`, async () => {
          const m = mundo();
          const extra = clave === '__proto__' ? { contaminado: true } : { prototype: { contaminado: true } };
          const inyeccion = `"${clave}":${JSON.stringify(extra)},`;
          const op = JSON.stringify(operacion(m));
          const crudo =
            lugar === 'la raíz'
              ? `{${inyeccion}"operations":[${op}]}`
              : lugar === 'la operación'
                ? `{"operations":[${op.replace(/^\{/, `{${inyeccion}`)}]}`
                : `{"operations":[${op.replace('"payload":{', `"payload":{${inyeccion}`)}]}`;
          const respuesta = await push(token(), { crudo });

          expect([200, 400]).toContain(respuesta.status);
          if (respuesta.status === 400) {
            esperarRechazo(respuesta, [400]);
          }
          expect(({} as Record<string, unknown>).contaminado).toBeUndefined();
          expect(respuesta.text).not.toContain('contaminado');
        });
      }
    }

    it('400 con JSON mal formado, sin revelar el error del analizador', async () => {
      esperarRechazo(await push(token(), { crudo: '{"operations": [ {"operationId": ' }), [400]);
    });
    it('400 o 415 si no se envía como JSON (formulario)', async () => {
      esperarRechazo(await push(token(), { crudo: 'operations=1', tipo: 'application/x-www-form-urlencoded' }), [400, 415]);
    });
    it('400 o 415 si se envía como texto plano', async () => {
      esperarRechazo(await push(token(), { crudo: JSON.stringify(lote(operacion(mundo()))), tipo: 'text/plain' }), [400, 415]);
    });
    it('400 o 415 si se envía como XML', async () => {
      esperarRechazo(await push(token(), { crudo: '<operations/>', tipo: 'application/xml' }), [400, 415]);
    });
    it('400 o 413 con un cuerpo de 200 KB', async () => {
      const m = mundo();
      await rechazado({ ...lote(operacion(m)), relleno: 'x'.repeat(200 * 1024) }, [400, 413]);
    });
    it('400 o 413 con un título de 200 KB', async () => {
      const m = mundo();
      await rechazado(lote(operacion(m, { payload: { asignacionId: m.asignacionA1, titulo: 'x'.repeat(200 * 1024) } })), [400, 413]);
    });

    for (const valor of ['no-es-uuid', "' OR '1'='1", '1; DROP TABLE cambio_sincronizado', '', 'a'.repeat(5000)]) {
      it(`400 con Idempotency-Key = ${valor.slice(0, 20) || 'vacío'}`, async () => {
        const m = mundo();
        const respuesta = await push(token(), { cuerpo: lote(operacion(m)), cabeceras: { 'Idempotency-Key': valor } });
        // Una clave vacía es como no enviarla: se admite un 200; el resto se rechaza
        if (valor === '' && respuesta.status === 200) {
          return;
        }
        esperarRechazo(respuesta, [400], valor);
      });
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------

/** Cinco tareas nuevas del docente D1: material para paginar. */
async function sembrarPaginas(ctx: ContextoSync, cantidad: number): Promise<OperacionSync[]> {
  const m = ctx.mundo();
  const operaciones = Array.from({ length: cantidad }, () => operacion(m));
  for (const o of operaciones) {
    await ctx.sincronizar(m.docenteMateria.token, o);
  }
  return operaciones;
}

function verificarParametrosDePull(ctx: ContextoSync): void {
  const { mundo, pull, leer } = ctx;
  const token = (): string => mundo().docenteMateria.token;

  /** Un cursor raro se rechaza (400) o entrega solo lo que esa cuenta ya puede ver; nunca otra información ni un 5xx. */
  async function sinFuga(actor: string, consulta: string): Promise<void> {
    const respuesta = await pull(actor, consulta);
    if (respuesta.status === 200) {
      const propios = idsDe(await leer(actor));
      expect((respuesta.body.changes as CambioPull[]).every((c) => propios.has(c.entityId)), consulta.slice(0, 80)).toBe(true);
      return;
    }
    esperarRechazo(respuesta, [400]);
  }

  describe('Paginación y cursor (pull)', () => {
    it('responde 200 con cambios, nextCursor y schemaVersion (control)', async () => {
      await sembrarPaginas(ctx, 1);
      const respuesta = await pull(token());

      expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
      expect(Array.isArray(respuesta.body.changes)).toBe(true);
      expect(respuesta.body.changes.length).toBeGreaterThan(0);
      expect(typeof respuesta.body.nextCursor).toBe('string');
      expect(Number.isInteger(respuesta.body.schemaVersion)).toBe(true);
    });

    for (const limite of ['0', '-1', '501', '1000', '99999999999999999999', 'abc', '1.5', '1e2', '0x10', ' 5', '5 ', '05', '', '1;2', "5' OR '1'='1", '%00', 'NaN', 'Infinity']) {
      it(`400 con limit=${limite || 'vacío'}`, async () => {
        esperarRechazo(await pull(token(), `?limit=${encodeURIComponent(limite)}`), [400], limite);
      });
    }
    it('400 si limit llega repetido (contaminación de parámetros)', async () => {
      esperarRechazo(await pull(token(), '?limit=1&limit=500'), [400]);
    });
    it('400 si limit llega como lista o como objeto', async () => {
      esperarRechazo(await pull(token(), '?limit[]=5'), [400]);
      esperarRechazo(await pull(token(), '?limit[$gt]=0'), [400]);
    });
    it('400 si cursor llega repetido', async () => {
      esperarRechazo(await pull(token(), '?cursor=a&cursor=b'), [400]);
    });

    for (const limite of [1, 2, LIMITE_MAXIMO]) {
      it(`limit=${limite} es válido y nunca devuelve más cambios de los pedidos`, async () => {
        await sembrarPaginas(ctx, 3);
        const respuesta = await pull(token(), `?limit=${limite}`);

        expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
        expect(respuesta.body.changes.length).toBeLessThanOrEqual(limite);
        expect(respuesta.body.changes.length).toBeGreaterThan(0);
      });
    }

    it('recorrer con limit=2 entrega todos los cambios, sin repetir ni saltarse ninguno', async () => {
      const sembradas = await sembrarPaginas(ctx, 5);
      const completo = (await leer(token())).map((c) => c.entityId);
      const paginado: string[] = [];
      let cursor: string | undefined;
      for (let pagina = 0; pagina < 500; pagina++) {
        const respuesta = await pull(token(), `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
        if (!respuesta.body.changes.length) {
          break;
        }
        paginado.push(...(respuesta.body.changes as CambioPull[]).map((c) => c.entityId));
        cursor = respuesta.body.nextCursor as string;
      }

      expect(new Set(paginado).size).toBe(paginado.length);
      expect([...paginado].sort()).toEqual([...completo].sort());
      expect(sembradas.every((o) => paginado.includes(o.entityId))).toBe(true);
    });

    it('es incremental: con el último cursor solo llega lo nuevo', async () => {
      const m = mundo();
      await leer(token());
      const ultimo = (await pull(token(), '?limit=500')).body.nextCursor as string;
      let cursor = ultimo;
      // Avanza hasta el final: una página vacía devuelve un cursor que sigue sirviendo
      for (let i = 0; i < 200; i++) {
        const respuesta = await pull(token(), `?limit=500&cursor=${encodeURIComponent(cursor)}`);
        if (!respuesta.body.changes.length) {
          cursor = respuesta.body.nextCursor;
          break;
        }
        cursor = respuesta.body.nextCursor;
      }
      const nueva = operacion(m);
      await ctx.sincronizar(token(), nueva);
      const respuesta = await pull(token(), `?cursor=${encodeURIComponent(cursor)}`);

      expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
      expect((respuesta.body.changes as CambioPull[]).map((c) => c.entityId)).toEqual([nueva.entityId]);
    });

    it('el cursor es opaco: no es un número ni deja ver identificadores', async () => {
      const m = mundo();
      const creada = operacion(m);
      await ctx.sincronizar(token(), creada);
      const { nextCursor } = (await pull(token())).body as { nextCursor: string };
      const visto = Buffer.from(nextCursor, 'base64url').toString('utf8');

      expect(nextCursor).not.toMatch(/^\d+$/);
      for (const secreto of [m.docenteMateria.usuarioId, m.docenteMateria.personaId, m.asignacionA1, creada.entityId]) {
        expect(nextCursor).not.toContain(secreto);
        expect(visto).not.toContain(secreto);
      }
      expect(nextCursor).not.toMatch(/^\s|\s$/);
    });

    const cursoresForjados: [string, string][] = [
      ['un texto cualquiera', 'no-es-un-cursor'],
      ['un número', '0'],
      ['un número negativo', '-1'],
      ['un número enorme', '99999999999999999999'],
      ['null', 'null'],
      ['SQL', "' OR '1'='1"],
      ['SQL apilado', "1; SELECT * FROM cambio_sincronizado; --"],
      ['recorrido de rutas', '../../etc/passwd'],
      ['byte nulo', '%00'],
      ['base64 de un JSON que pide todo', Buffer.from('{"seq":0,"usuarioId":"*","rol":"ADMIN"}').toString('base64url')],
      ['base64 de una posición sin firma', Buffer.from('0').toString('base64url')],
      ['un UUID', randomUUID()],
      ['10 000 caracteres', 'A'.repeat(10_000)],
    ];
    for (const [nombre, cursor] of cursoresForjados) {
      it(`un cursor forjado (${nombre}) se rechaza o no entrega nada ajeno`, async () => {
        await sinFuga(token(), `?cursor=${encodeURIComponent(cursor)}`);
      });
    }

    it('un cursor alterado o truncado se rechaza o no entrega nada ajeno', async () => {
      const valido = (await pull(token())).body.nextCursor as string;
      const cambiado = `${valido.slice(0, -1)}${valido.endsWith('A') ? 'B' : 'A'}`;
      for (const cursor of [cambiado, valido.slice(0, Math.floor(valido.length / 2)), `${valido}A`, `${valido}${valido}`]) {
        await sinFuga(token(), `?cursor=${encodeURIComponent(cursor)}`);
      }
    });

    it('el cursor de otra cuenta se rechaza o no entrega nada ajeno (docente con el cursor de otro docente)', async () => {
      const m = mundo();
      await ctx.sincronizar(m.docenteOtraMateria.token, operacion(m, { payload: { asignacionId: m.asignacionA2, titulo: `De D2 ${randomUUID()}` } }));
      const deOtro = (await pull(m.docenteOtraMateria.token)).body.nextCursor as string;

      await sinFuga(token(), `?cursor=${encodeURIComponent(deOtro)}`);
    });

    it('el cursor no sirve para escalar permisos: un estudiante con el cursor de un docente solo ve lo suyo', async () => {
      const m = mundo();
      const deDocente = (await pull(m.docenteMateria.token)).body.nextCursor as string;
      const deAdmin = (await pull(`Bearer ${tokenValido(['ADMIN'])}`)).body.nextCursor as string;

      for (const cursor of [deDocente, deAdmin]) {
        await sinFuga(m.estudianteControl.token, `?cursor=${encodeURIComponent(cursor)}`);
        await sinFuga(m.representanteControl.token, `?cursor=${encodeURIComponent(cursor)}`);
      }
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------

function verificarSinFugas({ mundo, push, pull }: ContextoSync): void {
  const hostiles = (m: MundoSincronizacion): [string, unknown][] => [
    ['operations con un arreglo anidado', { operations: [[operacion(m)]] }],
    ['operations con null', { operations: [null] }],
    ['payload con un objeto muy profundo', { operations: [operacion(m, { payload: JSON.parse(`{"asignacionId":"${m.asignacionA1}","a":${'{"a":'.repeat(500)}1${'}'.repeat(500)}}`) })] }],
    ['baseVersion en notación exponencial', { operations: [{ ...operacion(m), baseVersion: 1e308 }] }],
    ['entityId con SQL', { operations: [{ ...operacion(m), entityId: "x'; SELECT pg_sleep(5); --" }] }],
    ['título con SQL de PostgreSQL', { operations: [operacion(m, { payload: { asignacionId: m.asignacionA1, titulo: '$$; DELETE FROM tarea; $$' } })] }],
    ['payload con asignacionId arreglo', { operations: [operacion(m, { payload: { asignacionId: [m.asignacionA1], titulo: 'x' } })] }],
  ];

  describe('Sin fugas de información', () => {
    it('ninguna entrada hostil en push produce un error 5xx ni deja rastros internos', async () => {
      const m = mundo();
      for (const [nombre, cuerpo] of hostiles(m)) {
        const respuesta = await push(m.docenteMateria.token, { cuerpo });
        expect(respuesta.status, `${nombre}: ${respuesta.text.slice(0, 200)}`).toBeLessThan(500);
        for (const rastro of RASTROS_INTERNOS) {
          expect(respuesta.text, nombre).not.toMatch(rastro);
        }
      }
    });

    it('ninguna entrada hostil en pull produce un error 5xx ni deja rastros internos', async () => {
      const m = mundo();
      for (const consulta of ['?cursor=%', '?cursor=%E0%A4%A', '?limit=%00', '?cursor[]=1', '?cursor[a]=1&limit[b]=2', '?__proto__[x]=1', '?constructor[prototype][x]=1']) {
        const respuesta = await pull(m.docenteMateria.token, consulta);
        expect(respuesta.status, `${consulta}: ${respuesta.text.slice(0, 200)}`).toBeLessThan(500);
        for (const rastro of RASTROS_INTERNOS) {
          expect(respuesta.text, consulta).not.toMatch(rastro);
        }
      }
      expect(({} as Record<string, unknown>).x).toBeUndefined();
    });

    it('un rechazo no incluye el contenido enviado ni la pila del servidor', async () => {
      const m = mundo();
      const marca = `Marca-${randomUUID()}`;
      const respuesta = await push(m.docenteMateria.token, { cuerpo: lote(operacion(m, { operation: marca })) });

      esperarRechazo(respuesta, [400], marca);
      expect(Object.keys(respuesta.body).sort()).toEqual(expect.arrayContaining(['codigo', 'mensaje', 'timestamp']));
    });

    it('el 403 de escribir en lo ajeno no dice si la asignación existe ni a quién pertenece', async () => {
      const m = mundo();
      const respuesta = await push(m.docenteMateria.token, { cuerpo: lote(operacion(m, { payload: { asignacionId: m.asignacionB1, titulo: 'x' } })) });

      esperarRechazo(respuesta, [403]);
      for (const dato of [m.asignacionB1, m.docenteOtroCurso.personaId, m.docenteOtroCurso.usuarioId, m.cursoB]) {
        expect(respuesta.text).not.toContain(dato);
      }
    });

    it('el pull de un estudiante no incluye el docente que escribió ni el identificador de otras asignaciones', async () => {
      const m = mundo();
      const respuesta = await pull(m.estudianteControl.token, '?limit=500');

      expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
      for (const dato of [m.docenteMateria.usuarioId, m.docenteMateria.personaId, m.docenteOtroCurso.usuarioId, m.asignacionB1]) {
        expect(respuesta.text).not.toContain(dato);
      }
    });
  });
}
