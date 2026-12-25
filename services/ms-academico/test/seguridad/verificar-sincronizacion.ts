import { randomUUID } from 'node:crypto';
import { ADMIN, construirMundoSincronizacion, ContextoSync, crearContexto, docenteSinPersona, lote, MundoSincronizacion, operacion, SECRETARIA } from './ayudas-sincronizacion';
import { tokensRechazados, tokenValido } from './tokens';
import { esperarRechazo, ObtenerServidor } from './verificar-endpoint';
import { verificarEntradasSincronizacion } from './verificar-sincronizacion-entradas';
import { verificarConflictos, verificarIdempotencia, verificarVisibilidadPorRol } from './verificar-sincronizacion-estado';

// Suite de seguridad de la sincronización sin conexión (T1231-A, RNF-01): POST /sync/push y GET /sync/pull.
// Cubre, en este orden (cada categoría es un describe, y el reporte del CI las agrupa por su nombre):
//  1. Autenticación: los 13 tokens inválidos responden 401 en push y en pull.
//  2. Autorización de escritura: solo el docente, y solo sobre sus asignaciones; el lote se revisa completo antes de
//     aplicar nada.
//  3. Visibilidad por rol en pull: cada quien recibe solo lo suyo; el representante, solo lo de sus representados.
//  4. Idempotencia: un operationId se aplica una sola vez, también con otra Idempotency-Key y en paralelo.
//  5. Conflictos de versión: baseVersion viejo es CONFLICT con los datos del servidor y sin sobrescribir.
//  6. Validación de entradas, paginación y cursor, y ausencia de fugas (verificar-sincronizacion-entradas.ts).
//
// Decisiones donde el contrato (openapi/ms-academico.yaml, /sync/*) no fija el comportamiento; la suite acepta el
// conjunto de respuestas razonables y exige siempre las garantías de seguridad:
//  - operationId reutilizado con OTRO contenido, o desde OTRA cuenta: rechazo 400/409/422, o el resultado original;
//    nunca se pisa lo guardado ni se revela el contenido de la otra operación.
//  - baseVersion mayor que la del servidor: rechazo del lote o resultado FAILED/CONFLICT; nunca SYNCED.
//  - operationId repetido dentro del mismo lote: rechazo del lote, o aplicado una sola vez.
//  - cursor alterado, inventado o de otra cuenta: 400, o un lote que solo contiene lo que esa cuenta puede ver.
//  - un cambio ajeno o inexistente responde 403 con el mismo cuerpo (no se averigua qué existe).
// Escenario armado por la API (el de calificaciones): curso A con las asignaciones A1 (docente D1) y A2 (docente D2),
// curso B con B1 (docente D3), un estudiante E de control con su representante R, y otro estudiante F en el curso B.

export type { MundoSincronizacion };
export { construirMundoSincronizacion };

export function verificarSincronizacion(obtener: ObtenerServidor, mundo: () => MundoSincronizacion): void {
  const ctx = crearContexto(obtener, mundo);

  describe('Sincronización sin conexión (RNF-01): POST /sync/push y GET /sync/pull', () => {
    verificarAutenticacion(ctx);
    verificarAutorizacionDeEscritura(ctx);
    verificarVisibilidadPorRol(ctx);
    verificarIdempotencia(ctx);
    verificarConflictos(ctx);
    verificarEntradasSincronizacion(ctx);
  });
}

// ---------------------------------------------------------------------------------------------------------------

function verificarAutenticacion({ mundo, push, pull, cambioDe }: ContextoSync): void {
  describe('Autenticación', () => {
    it('el docente de la asignación sincroniza una tarea y la recibe por pull (control)', async () => {
      const m = mundo();
      const creada = operacion(m);
      const respuesta = await push(m.docenteMateria.token, { cuerpo: lote(creada) });

      expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
      expect(respuesta.body.results).toEqual([expect.objectContaining({ operationId: creada.operationId, status: 'SYNCED', entityId: creada.entityId, serverVersion: 1 })]);
      expect(typeof respuesta.body.nextCursor).toBe('string');
      expect(await cambioDe(m.docenteMateria.token, creada.entityId)).toMatchObject({ entity: 'tarea', serverVersion: 1, data: { titulo: creada.payload.titulo } });
    });

    for (const token of tokensRechazados()) {
      it(`401 en push con token ${token.nombre}`, async () => {
        const m = mundo();
        const creada = operacion(m);
        esperarRechazo(await push(token.cabecera, { cuerpo: lote(creada) }), [401]);
        // Sin token no se aplica nada
        expect(await cambioDe(m.docenteMateria.token, creada.entityId)).toBeUndefined();
      });
      it(`401 en pull con token ${token.nombre}`, async () => {
        esperarRechazo(await pull(token.cabecera), [401]);
      });
    }

    it('403 si el docente aún no cambia su clave temporal (push y pull)', async () => {
      const m = mundo();
      const temporal = `Bearer ${tokenValido(['DOCENTE'], { sub: m.docenteMateria.usuarioId, debe_cambiar_clave: true })}`;
      esperarRechazo(await push(temporal, { cuerpo: lote(operacion(m)) }), [403]);
      esperarRechazo(await pull(temporal), [403]);
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------

function verificarAutorizacionDeEscritura({ mundo, push, cambioDe, sincronizar }: ContextoSync): void {
  describe('Autorización de escritura (push)', () => {
    const sinPermiso: [string, (m: MundoSincronizacion) => string][] = [
      ['el estudiante', (m) => m.estudianteControl.token],
      ['su representante', (m) => m.representanteControl.token],
      ['la secretaría', () => SECRETARIA],
      // Decisión de la referencia: el administrador no escribe notas ni asistencia por la cola sin conexión (RF-17)
      ['el administrador', () => ADMIN],
      ['un docente sin persona registrada', () => docenteSinPersona()],
    ];
    for (const [nombre, actor] of sinPermiso) {
      it(`403 si escribe ${nombre}, y no se aplica nada`, async () => {
        const m = mundo();
        const creada = operacion(m);
        esperarRechazo(await push(actor(m), { cuerpo: lote(creada) }), [403]);
        expect(await cambioDe(m.docenteMateria.token, creada.entityId)).toBeUndefined();
      });
    }

    // [descripción, asignación a la que apunta, quién dueño la ve]
    const ajenas: [string, (m: MundoSincronizacion) => string, (m: MundoSincronizacion) => string][] = [
      ['otra materia del mismo curso (A2)', (m) => m.asignacionA2, (m) => m.docenteOtraMateria.token],
      ['la misma materia en otro curso (B1)', (m) => m.asignacionB1, (m) => m.docenteOtroCurso.token],
      ['una asignación inventada', () => randomUUID(), (m) => m.docenteMateria.token],
    ];
    for (const [nombre, asignacion, dueno] of ajenas) {
      it(`403 si el docente de A1 envía cambios sobre ${nombre}, y no se aplica nada`, async () => {
        const m = mundo();
        const ajena = operacion(m, { payload: { asignacionId: asignacion(m), titulo: `Ajena ${randomUUID()}` } });
        esperarRechazo(await push(m.docenteMateria.token, { cuerpo: lote(ajena) }), [403]);
        expect(await cambioDe(dueno(m), ajena.entityId)).toBeUndefined();
      });
    }

    it('403 idéntico para una asignación ajena y una inventada (no se puede averiguar cuáles existen)', async () => {
      const m = mundo();
      const enviar = (asignacionId: string): ReturnType<ContextoSync['push']> =>
        push(m.docenteMateria.token, { cuerpo: lote(operacion(m, { payload: { asignacionId, titulo: 'Ajena' } })) });
      const [ajena, inventada] = [await enviar(m.asignacionA2), await enviar(randomUUID())];

      esperarRechazo(ajena, [403]);
      esperarRechazo(inventada, [403]);
      expect([ajena.body.codigo, ajena.body.mensaje]).toEqual([inventada.body.codigo, inventada.body.mensaje]);
    });

    it('403 si cambia una entidad de otro docente usando su propia asignación; no se filtra ni se pisa su contenido', async () => {
      const m = mundo();
      const secreto = `Secreto ${randomUUID()}`;
      const original = operacion(m, { payload: { asignacionId: m.asignacionA1, titulo: secreto } });
      await sincronizar(m.docenteMateria.token, original);

      const intento = operacion(m, {
        entityId: original.entityId,
        operation: 'UPDATE',
        baseVersion: 1,
        payload: { asignacionId: m.asignacionA2, titulo: 'Pisado' },
      });
      const respuesta = await push(m.docenteOtraMateria.token, { cuerpo: lote(intento) });

      esperarRechazo(respuesta, [403]);
      expect(respuesta.text).not.toContain(secreto);
      for (const campo of ['serverData', 'serverVersion', 'conflict', 'results']) {
        expect(respuesta.body, campo).not.toHaveProperty(campo);
      }
      expect(await cambioDe(m.docenteMateria.token, original.entityId)).toMatchObject({ serverVersion: 1, data: { titulo: secreto } });
    });

    it('403 en un lote mixto (una operación propia y una ajena): el lote entero queda sin aplicar', async () => {
      const m = mundo();
      const propia = operacion(m);
      const ajena = operacion(m, { payload: { asignacionId: m.asignacionB1, titulo: 'Ajena' } });
      esperarRechazo(await push(m.docenteMateria.token, { cuerpo: lote(propia, ajena) }), [403]);

      expect(await cambioDe(m.docenteMateria.token, propia.entityId)).toBeUndefined();
      expect(await cambioDe(m.docenteOtroCurso.token, ajena.entityId)).toBeUndefined();
    });

    it('403 si califica a un estudiante de otro curso con una asignación propia', async () => {
      const m = mundo();
      const calificacion = operacion(m, {
        entity: 'calificacion',
        changedFields: ['notaFinal'],
        payload: { asignacionId: m.asignacionA1, matriculaId: m.matriculaOtroCurso, notaFinal: 10 },
      });
      esperarRechazo(await push(m.docenteMateria.token, { cuerpo: lote(calificacion) }), [403]);
      expect(await cambioDe(m.docenteOtroCurso.token, calificacion.entityId)).toBeUndefined();
    });

    it('el cuerpo no puede decir quién es el docente: un docenteId o usuarioId enviado no cambia el resultado', async () => {
      const m = mundo();
      const ajena = operacion(m, { payload: { asignacionId: m.asignacionA2, docenteId: m.docenteOtraMateria.personaId, usuarioId: m.docenteOtraMateria.usuarioId, titulo: 'Suplantada' } });
      const respuesta = await push(m.docenteMateria.token, { cuerpo: { ...lote(ajena), docenteId: m.docenteOtraMateria.personaId } });

      expect([400, 403]).toContain(respuesta.status);
      expect(await cambioDe(m.docenteOtraMateria.token, ajena.entityId)).toBeUndefined();
    });
  });
}
