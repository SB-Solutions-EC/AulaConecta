import { randomUUID } from 'node:crypto';
import { ADMIN, CambioPull, ContextoSync, docenteSinPersona, idsDe, lote, modificacion, MundoSincronizacion, noAplicada, operacion, OperacionSync, resultadoDe, SECRETARIA } from './ayudas-sincronizacion';
import { RASTROS_INTERNOS } from './entradas-maliciosas';
import { esperarRechazo } from './verificar-endpoint';

// Categorías de la suite de sincronización que dependen del estado guardado: qué ve cada rol, repetir un
// operationId y los conflictos de versión (ver verificar-sincronizacion.ts).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------------------------------------------

interface Sembrado {
  tareaA1: OperacionSync;
  notaA1: OperacionSync;
  tareaA2: OperacionSync;
  notaA2: OperacionSync;
  tareaB1: OperacionSync;
  notaB1: OperacionSync;
  /** Texto que solo aparece en lo sembrado del curso B: si llega a alguien de A, hubo una fuga. */
  marcaB: string;
}

/** Cada docente sincroniza una tarea y una calificación en su asignación. */
async function sembrar(ctx: ContextoSync): Promise<Sembrado> {
  const m = ctx.mundo();
  const marca = randomUUID();
  const tarea = (asignacionId: string, titulo: string): OperacionSync => operacion(m, { payload: { asignacionId, titulo } });
  const nota = (asignacionId: string, matriculaId: string, titulo: string): OperacionSync =>
    operacion(m, { entity: 'calificacion', changedFields: ['notaFinal'], payload: { asignacionId, matriculaId, titulo, notaFinal: 9 } });
  const sembrado: Sembrado = {
    tareaA1: tarea(m.asignacionA1, `Tarea A1 ${marca}`),
    notaA1: nota(m.asignacionA1, m.matriculaControl, `Nota A1 ${marca}`),
    tareaA2: tarea(m.asignacionA2, `Tarea A2 ${marca}`),
    notaA2: nota(m.asignacionA2, m.matriculaControl, `Nota A2 ${marca}`),
    tareaB1: tarea(m.asignacionB1, `Tarea B1 ${marca}`),
    notaB1: nota(m.asignacionB1, m.matriculaOtroCurso, `Nota B1 ${marca}`),
    marcaB: `B1 ${marca}`,
  };
  await ctx.sincronizar(m.docenteMateria.token, sembrado.tareaA1);
  await ctx.sincronizar(m.docenteMateria.token, sembrado.notaA1);
  await ctx.sincronizar(m.docenteOtraMateria.token, sembrado.tareaA2);
  await ctx.sincronizar(m.docenteOtraMateria.token, sembrado.notaA2);
  await ctx.sincronizar(m.docenteOtroCurso.token, sembrado.tareaB1);
  await ctx.sincronizar(m.docenteOtroCurso.token, sembrado.notaB1);
  return sembrado;
}

export function verificarVisibilidadPorRol(ctx: ContextoSync): void {
  const { mundo, pull, leer } = ctx;

  describe('Visibilidad por rol (pull)', () => {
    let s: Sembrado;
    const ids = (...operaciones: OperacionSync[]): string[] => operaciones.map((o) => o.entityId);

    beforeAll(async () => {
      s = await sembrar(ctx);
    });

    it('cada docente recibe solo lo de sus asignaciones', async () => {
      const m = mundo();
      const [d1, d2, d3] = [idsDe(await leer(m.docenteMateria.token)), idsDe(await leer(m.docenteOtraMateria.token)), idsDe(await leer(m.docenteOtroCurso.token))];

      expect(ids(s.tareaA1, s.notaA1).every((id) => d1.has(id))).toBe(true);
      expect(ids(s.tareaA2, s.notaA2, s.tareaB1, s.notaB1).some((id) => d1.has(id))).toBe(false);
      expect(ids(s.tareaA2, s.notaA2).every((id) => d2.has(id))).toBe(true);
      expect(ids(s.tareaA1, s.notaA1, s.tareaB1, s.notaB1).some((id) => d2.has(id))).toBe(false);
      expect(ids(s.tareaB1, s.notaB1).every((id) => d3.has(id))).toBe(true);
      expect(ids(s.tareaA1, s.notaA1, s.tareaA2, s.notaA2).some((id) => d3.has(id))).toBe(false);
    });

    for (const [nombre, actor] of [
      ['el estudiante', (m: MundoSincronizacion) => m.estudianteControl.token],
      ['su representante', (m: MundoSincronizacion) => m.representanteControl.token],
    ] as const) {
      it(`${nombre} recibe sus notas y las tareas de su curso, y nada del otro curso`, async () => {
        const m = mundo();
        const respuesta = await pull(actor(m), '?limit=500');
        const vistos = idsDe(await leer(actor(m)));

        expect(ids(s.notaA1, s.notaA2, s.tareaA1, s.tareaA2).every((id) => vistos.has(id))).toBe(true);
        expect(ids(s.notaB1, s.tareaB1).some((id) => vistos.has(id))).toBe(false);
        expect(respuesta.text).not.toContain(s.marcaB);
      });
    }

    it('el estudiante del curso B recibe lo de su curso y ningún dato del curso A', async () => {
      const m = mundo();
      const vistos = await leer(m.estudianteOtroCurso.token);
      const texto = JSON.stringify(vistos);

      expect(ids(s.notaB1, s.tareaB1).every((id) => idsDe(vistos).has(id))).toBe(true);
      expect(ids(s.notaA1, s.notaA2, s.tareaA1, s.tareaA2).some((id) => idsDe(vistos).has(id))).toBe(false);
      expect(texto).not.toContain(s.tareaA1.payload.titulo);
      expect(texto).not.toContain(s.notaA1.payload.titulo);
    });

    it('el representante no puede pedir a otro estudiante con parámetros: se rechaza o recibe lo mismo que sin ellos', async () => {
      const m = mundo();
      const propios = idsDe(await leer(m.representanteControl.token));
      for (const consulta of [`?estudianteId=${m.estudianteOtroCurso.personaId}`, `?matriculaId=${m.matriculaOtroCurso}`, `?usuarioId=${m.estudianteOtroCurso.usuarioId}`]) {
        const respuesta = await pull(m.representanteControl.token, consulta);
        if (respuesta.status !== 200) {
          esperarRechazo(respuesta, [400]);
          continue;
        }
        expect((respuesta.body.changes as CambioPull[]).every((c) => propios.has(c.entityId)), consulta).toBe(true);
        expect(respuesta.text).not.toContain(s.marcaB);
      }
    });

    it('403 en pull para la secretaría: sin acceso a las notas (RN-17)', async () => {
      esperarRechazo(await pull(SECRETARIA), [403]);
    });

    it('un docente sin persona registrada no recibe nada: 403 o un lote vacío', async () => {
      const respuesta = await pull(docenteSinPersona());
      if (respuesta.status === 200) {
        expect(respuesta.body.changes).toEqual([]);
        return;
      }
      esperarRechazo(respuesta, [403]);
    });

    it('el administrador recibe todo lo sincronizado', async () => {
      const vistos = idsDe(await leer(ADMIN));
      expect(ids(s.tareaA1, s.notaA2, s.tareaB1, s.notaB1).every((id) => vistos.has(id))).toBe(true);
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------

export function verificarIdempotencia(ctx: ContextoSync): void {
  const { mundo, push, cambioDe, sincronizar } = ctx;
  const version = async (token: string, entityId: string): Promise<number | undefined> => (await cambioDe(token, entityId))?.serverVersion;

  describe('Idempotencia y repetición de operaciones', () => {
    it('el mismo operationId enviado dos veces se aplica una sola vez y devuelve el resultado original', async () => {
      const m = mundo();
      const token = m.docenteMateria.token;
      const creada = operacion(m);
      await sincronizar(token, creada);
      const cambio = modificacion(m, creada, 1, `Cambio ${randomUUID()}`);

      const primera = await push(token, { cuerpo: lote(cambio) });
      const segunda = await push(token, { cuerpo: lote(cambio) });

      expect(resultadoDe(primera, cambio.operationId)).toMatchObject({ status: 'SYNCED', serverVersion: 2 });
      expect(resultadoDe(segunda, cambio.operationId)).toMatchObject({ status: 'SYNCED', serverVersion: 2 });
      expect(await version(token, creada.entityId)).toBe(2);
    });

    it('con distinta Idempotency-Key el operationId manda: sigue aplicándose una sola vez', async () => {
      const m = mundo();
      const creada = operacion(m);
      for (const clave of [randomUUID(), randomUUID(), undefined]) {
        const cabeceras = clave ? { 'Idempotency-Key': clave } : undefined;
        const respuesta = await push(m.docenteMateria.token, { cuerpo: lote(creada), cabeceras });
        expect(resultadoDe(respuesta, creada.operationId), respuesta.text.slice(0, 300)).toMatchObject({ status: 'SYNCED', serverVersion: 1 });
      }
      expect(await version(m.docenteMateria.token, creada.entityId)).toBe(1);
    });

    it('la misma Idempotency-Key con otro operationId y otro contenido no repite ni pisa la primera operación', async () => {
      const m = mundo();
      const clave = randomUUID();
      const primera = operacion(m);
      const segunda = operacion(m);
      await push(m.docenteMateria.token, { cuerpo: lote(primera), cabeceras: { 'Idempotency-Key': clave } });
      const respuesta = await push(m.docenteMateria.token, { cuerpo: lote(segunda), cabeceras: { 'Idempotency-Key': clave } });

      // Decisión: la clave del lote es informativa; la operación nueva se aplica o se rechaza, y la primera queda intacta
      expect([200, 400, 409, 422]).toContain(respuesta.status);
      expect(await cambioDe(m.docenteMateria.token, primera.entityId)).toMatchObject({ serverVersion: 1, data: { titulo: primera.payload.titulo } });
    });

    it('un operationId reutilizado con otro contenido no pisa el original', async () => {
      const m = mundo();
      const token = m.docenteMateria.token;
      const original = operacion(m);
      await sincronizar(token, original);
      const otroContenido = { ...original, payload: { ...original.payload, titulo: `Otro ${randomUUID()}` } };
      const respuesta = await push(token, { cuerpo: lote(otroContenido) });

      // Decisión: se rechaza (400/409/422) o se devuelve el resultado original; nunca se aplica el contenido nuevo
      if (respuesta.status === 200) {
        expect(resultadoDe(respuesta, original.operationId)).toMatchObject({ status: 'SYNCED', serverVersion: 1 });
      } else {
        esperarRechazo(respuesta, [400, 409, 422]);
      }
      expect(await cambioDe(token, original.entityId)).toMatchObject({ serverVersion: 1, data: { titulo: original.payload.titulo } });
    });

    it('un operationId reutilizado por otra cuenta no devuelve ni pisa lo de la primera', async () => {
      const m = mundo();
      const secreto = `Secreto ${randomUUID()}`;
      const original = operacion(m, { payload: { asignacionId: m.asignacionA1, titulo: secreto } });
      await sincronizar(m.docenteMateria.token, original);

      const ajena = operacion(m, { operationId: original.operationId, payload: { asignacionId: m.asignacionA2, titulo: 'Propia' } });
      const respuesta = await push(m.docenteOtraMateria.token, { cuerpo: lote(ajena) });

      // Decisión: se rechaza, o se trata como una operación independiente de esa cuenta; el resultado ajeno no se revela
      expect([200, 400, 403, 409, 422]).toContain(respuesta.status);
      expect(respuesta.text).not.toContain(secreto);
      expect(respuesta.text).not.toContain(original.entityId);
      expect(await cambioDe(m.docenteMateria.token, original.entityId)).toMatchObject({ serverVersion: 1, data: { titulo: secreto } });
    });

    it('un operationId repetido dentro del mismo lote se rechaza o se aplica una sola vez', async () => {
      const m = mundo();
      const creada = operacion(m);
      const respuesta = await push(m.docenteMateria.token, { cuerpo: lote(creada, creada) });

      if (respuesta.status !== 200) {
        esperarRechazo(respuesta, [400, 422]);
      }
      expect([undefined, 1]).toContain(await version(m.docenteMateria.token, creada.entityId));
    });

    it('un operationId repetido dentro del mismo lote con otro contenido no aplica las dos versiones', async () => {
      const m = mundo();
      const primera = operacion(m);
      const segunda = { ...primera, payload: { ...primera.payload, titulo: `Segunda ${randomUUID()}` } };
      const respuesta = await push(m.docenteMateria.token, { cuerpo: lote(primera, segunda) });

      if (respuesta.status !== 200) {
        esperarRechazo(respuesta, [400, 422]);
      }
      expect([undefined, 1]).toContain(await version(m.docenteMateria.token, primera.entityId));
    });

    it('cinco envíos simultáneos del mismo operationId aplican el cambio una sola vez y no dan 5xx', async () => {
      const m = mundo();
      const token = m.docenteMateria.token;
      const creada = operacion(m);
      const respuestas = await Promise.all(Array.from({ length: 5 }, () => push(token, { cuerpo: lote(creada) })));

      for (const respuesta of respuestas) {
        expect(respuesta.status, respuesta.text.slice(0, 300)).toBeLessThan(500);
      }
      const aplicadas = respuestas.filter((r) => resultadoDe(r, creada.operationId)?.status === 'SYNCED');
      expect(aplicadas.length).toBeGreaterThan(0);
      for (const respuesta of aplicadas) {
        expect(resultadoDe(respuesta, creada.operationId)?.serverVersion).toBe(1);
      }
      expect(await version(token, creada.entityId)).toBe(1);
    });

    it('repetir una operación en conflicto devuelve el mismo conflicto y no cambia nada', async () => {
      const m = mundo();
      const token = m.docenteMateria.token;
      const creada = operacion(m);
      await sincronizar(token, creada);
      await sincronizar(token, modificacion(m, creada, 1, `Nuevo ${randomUUID()}`));
      const vieja = modificacion(m, creada, 1, `Pisado ${randomUUID()}`);

      const primera = await push(token, { cuerpo: lote(vieja) });
      const segunda = await push(token, { cuerpo: lote(vieja) });

      expect(resultadoDe(primera, vieja.operationId)?.status).toBe('CONFLICT');
      expect(resultadoDe(segunda, vieja.operationId)?.status).toBe('CONFLICT');
      expect(await version(token, creada.entityId)).toBe(2);
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------

export function verificarConflictos(ctx: ContextoSync): void {
  const { mundo, push, cambioDe, sincronizar } = ctx;
  const token = (): string => mundo().docenteMateria.token;

  /** Entidad en la versión 2 del servidor (creada y modificada): la base para probar versiones viejas. */
  async function enVersionDos(): Promise<{ creada: OperacionSync; titulo: string }> {
    const m = mundo();
    const creada = operacion(m);
    await sincronizar(token(), creada);
    const titulo = `Servidor ${randomUUID()}`;
    await sincronizar(token(), modificacion(m, creada, 1, titulo));
    return { creada, titulo };
  }

  describe('Conflictos de versión', () => {
    it('un baseVersion viejo es CONFLICT con los datos del servidor y no sobrescribe', async () => {
      const m = mundo();
      const { creada, titulo } = await enVersionDos();
      const vieja = modificacion(m, creada, 1, `Pisado ${randomUUID()}`);
      const respuesta = await push(token(), { cuerpo: lote(vieja) });
      const resultado = resultadoDe(respuesta, vieja.operationId);

      expect(resultado?.status, respuesta.text.slice(0, 300)).toBe('CONFLICT');
      expect(resultado?.conflicto).toMatchObject({
        status: 'CONFLICT',
        entityId: creada.entityId,
        baseVersion: 1,
        serverVersion: 2,
        serverData: { titulo },
        conflictingFields: expect.arrayContaining(['titulo']),
      });
      expect(resultado?.conflicto?.serverUpdatedBy).toMatch(UUID);
      expect(Number.isNaN(Date.parse(resultado?.conflicto?.serverUpdatedAt))).toBe(false);
      expect(await cambioDe(token(), creada.entityId)).toMatchObject({ serverVersion: 2, data: { titulo } });
    });

    it('el cuerpo del conflicto no trae rastros internos ni datos de otras asignaciones', async () => {
      const m = mundo();
      const marca = randomUUID();
      await sincronizar(m.docenteOtraMateria.token, operacion(m, { payload: { asignacionId: m.asignacionA2, titulo: `Ajena ${marca}` } }));
      const { creada } = await enVersionDos();
      const vieja = modificacion(m, creada, 0, 'Pisado');
      const respuesta = await push(token(), { cuerpo: lote(vieja) });

      expect(resultadoDe(respuesta, vieja.operationId)?.status).toBe('CONFLICT');
      expect(respuesta.text).not.toContain(marca);
      for (const rastro of RASTROS_INTERNOS) {
        expect(respuesta.text).not.toMatch(rastro);
      }
    });

    it('un conflicto no impide procesar el resto del lote: hay un resultado por operación y en el mismo orden', async () => {
      const m = mundo();
      const { creada } = await enVersionDos();
      const vieja = modificacion(m, creada, 1, `Pisado ${randomUUID()}`);
      const [nueva1, nueva2] = [operacion(m), operacion(m)];
      const respuesta = await push(token(), { cuerpo: lote(nueva1, vieja, nueva2) });

      expect(respuesta.status, respuesta.text.slice(0, 300)).toBe(200);
      expect((respuesta.body.results as { operationId: string }[]).map((r) => r.operationId)).toEqual([nueva1.operationId, vieja.operationId, nueva2.operationId]);
      expect(resultadoDe(respuesta, nueva1.operationId)?.status).toBe('SYNCED');
      expect(resultadoDe(respuesta, vieja.operationId)?.status).toBe('CONFLICT');
      expect(resultadoDe(respuesta, nueva2.operationId)?.status).toBe('SYNCED');
      expect(await cambioDe(token(), nueva2.entityId)).toMatchObject({ serverVersion: 1 });
    });

    it('un baseVersion en la versión actual se aplica y sube la versión en 1', async () => {
      const m = mundo();
      const { creada } = await enVersionDos();
      const titulo = `Al día ${randomUUID()}`;
      const resultado = await sincronizar(token(), modificacion(m, creada, 2, titulo));

      expect(resultado.serverVersion).toBe(3);
      expect(await cambioDe(token(), creada.entityId)).toMatchObject({ serverVersion: 3, data: { titulo } });
    });

    it('un baseVersion mayor que el del servidor nunca queda SYNCED ni cambia el registro', async () => {
      const m = mundo();
      const { creada, titulo } = await enVersionDos();
      const futura = modificacion(m, creada, 99, `Futura ${randomUUID()}`);
      const respuesta = await push(token(), { cuerpo: lote(futura) });

      expect(noAplicada(respuesta, futura.operationId), respuesta.text.slice(0, 300)).toBe(true);
      expect(respuesta.status).toBeLessThan(500);
      expect(await cambioDe(token(), creada.entityId)).toMatchObject({ serverVersion: 2, data: { titulo } });
    });

    it('CREATE sobre un entityId que ya existe es conflicto: no lo sobrescribe', async () => {
      const m = mundo();
      const { creada, titulo } = await enVersionDos();
      const duplicada = operacion(m, { entityId: creada.entityId, payload: { asignacionId: m.asignacionA1, titulo: 'Duplicada' } });
      const respuesta = await push(token(), { cuerpo: lote(duplicada) });

      expect(noAplicada(respuesta, duplicada.operationId), respuesta.text.slice(0, 300)).toBe(true);
      expect(await cambioDe(token(), creada.entityId)).toMatchObject({ serverVersion: 2, data: { titulo } });
    });

    it('UPDATE de una entidad que no existe no la crea', async () => {
      const m = mundo();
      const fantasma = operacion(m, { operation: 'UPDATE', baseVersion: 1 });
      const respuesta = await push(token(), { cuerpo: lote(fantasma) });

      expect(noAplicada(respuesta, fantasma.operationId), respuesta.text.slice(0, 300)).toBe(true);
      expect(respuesta.status).toBeLessThan(500);
      expect(await cambioDe(token(), fantasma.entityId)).toBeUndefined();
    });

    it('una baja lógica con baseVersion viejo es conflicto y no borra', async () => {
      const m = mundo();
      const { creada, titulo } = await enVersionDos();
      const baja = operacion(m, { entity: creada.entity, entityId: creada.entityId, operation: 'DELETE_LOGICAL', baseVersion: 1, payload: creada.payload });
      const respuesta = await push(token(), { cuerpo: lote(baja) });

      expect(resultadoDe(respuesta, baja.operationId)?.status).toBe('CONFLICT');
      expect(await cambioDe(token(), creada.entityId)).toMatchObject({ operation: 'UPDATE', serverVersion: 2, data: { titulo } });
    });

    it('una baja lógica con la versión al día llega por pull como DELETE_LOGICAL y la versión sube', async () => {
      const m = mundo();
      const { creada } = await enVersionDos();
      const baja = operacion(m, { entity: creada.entity, entityId: creada.entityId, operation: 'DELETE_LOGICAL', baseVersion: 2, payload: creada.payload });
      await sincronizar(token(), baja);

      expect(await cambioDe(token(), creada.entityId)).toMatchObject({ operation: 'DELETE_LOGICAL', serverVersion: 3 });
    });

    it('lo que ya se dio de baja no se puede modificar de nuevo', async () => {
      const m = mundo();
      const { creada } = await enVersionDos();
      await sincronizar(token(), operacion(m, { entity: creada.entity, entityId: creada.entityId, operation: 'DELETE_LOGICAL', baseVersion: 2, payload: creada.payload }));
      const revivir = modificacion(m, creada, 3, 'Revivida');
      const respuesta = await push(token(), { cuerpo: lote(revivir) });

      expect(noAplicada(respuesta, revivir.operationId), respuesta.text.slice(0, 300)).toBe(true);
      expect(await cambioDe(token(), creada.entityId)).toMatchObject({ operation: 'DELETE_LOGICAL', serverVersion: 3 });
    });

    it('el mismo entityId con otro tipo de entidad no se mezcla', async () => {
      const m = mundo();
      const { creada, titulo } = await enVersionDos();
      const otraEntidad = operacion(m, { entity: 'planificacion', entityId: creada.entityId, operation: 'UPDATE', baseVersion: 2, payload: creada.payload });
      const respuesta = await push(token(), { cuerpo: lote(otraEntidad) });

      expect(noAplicada(respuesta, otraEntidad.operationId), respuesta.text.slice(0, 300)).toBe(true);
      expect(await cambioDe(token(), creada.entityId)).toMatchObject({ entity: 'tarea', serverVersion: 2, data: { titulo } });
    });
  });
}
