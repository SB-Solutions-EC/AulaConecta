import { Body, Controller, Get, Headers, HttpCode, Injectable, Module, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsObject, IsString, isUUID, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Roles, UsuarioActual } from '../../../src/autenticacion/guardia-jwt';
import { UsuarioToken } from '../../../src/autenticacion/verificador-jwt';
import { ExcepcionApi, ExcepcionConflictoVersion } from '../../../src/comun/excepcion-api';
import { Identificador, Opcional, esTextoLibreValido } from '../../../src/comun/validadores';
import { AlmacenReferencia, ModuloMatriculaReferencia } from './modulo-matricula-referencia';

// Implementación de referencia de POST /sync/push y GET /sync/pull (RNF-01) que cumple la suite de seguridad de la
// sincronización (T1231-A). Guarda en memoria y no forma parte del servicio; muestra cómo:
//  - dejar escribir solo al docente y solo sobre sus asignaciones, decidido con el usuario del token y revisando
//    TODO el lote antes de aplicar nada (un 403 no deja cambios a medias);
//  - registrar cada operationId con la huella de su contenido: repetirlo devuelve el resultado original sin
//    aplicar dos veces; reutilizarlo con otro contenido, o desde otra cuenta, se rechaza (422) sin revelar nada;
//  - comparar baseVersion con la version del servidor: menor es CONFLICT (con los datos del servidor, sin
//    sobrescribir), mayor es FAILED; un lote de una sola operación en conflicto responde 409;
//  - entregar en pull solo lo que cada rol puede ver, con un cursor opaco firmado para la cuenta que lo recibió.
// Decisión sobre `nextCursor` de push: es la posición ANTES de aplicar el lote, para que la PWA no se salte
// cambios de otros dispositivos si lo usa para avanzar su cursor (lo propio llega de nuevo, y es idempotente).

const ENTIDADES = ['asistencia', 'calificacion', 'planificacion', 'tarea', 'entrega', 'comportamiento'] as const;
const OPERACIONES = ['CREATE', 'UPDATE', 'DELETE_LOGICAL'] as const;
const VERSION_MAXIMA = 2_147_483_647;
const MAXIMO_OPERACIONES = 50;
const MAXIMO_CAMPOS_PAYLOAD = 20;
const MAXIMO_TITULO = 200;
const LIMITE_POR_DEFECTO = 100;
const ESQUEMA = 1;

const denegado = (): ExcepcionApi => new ExcepcionApi(403, 'ACCESO_DENEGADO', 'No tienes permiso para esta acción.');
const invalido = (mensaje: string): ExcepcionApi => new ExcepcionApi(400, 'DATOS_INVALIDOS', mensaje);

class OperacionSync {
  @Identificador() operationId: string;
  @IsIn(ENTIDADES, { message: 'entity no es una entidad sincronizable' }) entity: (typeof ENTIDADES)[number];
  @Identificador() entityId: string;
  @IsIn(OPERACIONES, { message: 'operation debe ser CREATE, UPDATE o DELETE_LOGICAL' }) operation: (typeof OPERACIONES)[number];
  @IsInt({ message: 'baseVersion debe ser un entero' })
  @Min(0, { message: 'baseVersion no puede ser negativa' })
  @Max(VERSION_MAXIMA, { message: 'baseVersion está fuera de rango' })
  baseVersion: number;
  @IsArray({ message: 'changedFields debe ser una lista' })
  @ArrayMaxSize(MAXIMO_CAMPOS_PAYLOAD, { message: 'changedFields admite 20 campos como máximo' })
  @IsString({ each: true, message: 'cada campo de changedFields debe ser texto' })
  @Matches(/^[A-Za-z][A-Za-z0-9]{0,39}$/, { each: true, message: 'changedFields tiene un nombre de campo no permitido' })
  changedFields: string[];
  @IsObject({ message: 'payload debe ser un objeto' }) payload: Record<string, unknown>;
}

class SolicitudSyncPush {
  @Opcional() @Identificador() deviceId?: string;
  @IsArray({ message: 'operations debe ser una lista' })
  @ArrayMinSize(1, { message: 'operations necesita al menos una operación' })
  @ArrayMaxSize(MAXIMO_OPERACIONES, { message: 'operations admite 50 operaciones como máximo' })
  // Sin esto, un arreglo dentro de la lista pasa la validación anidada (no es un objeto con las reglas de OperacionSync)
  @IsObject({ each: true, message: 'cada operación debe ser un objeto' })
  @ValidateNested({ each: true })
  @Type(() => OperacionSync)
  operations: OperacionSync[];
}

class FiltroSyncPull {
  // Solo texto (un parámetro repetido llega como lista) y sin ceros a la izquierda: enteros de 1 a 500
  @Opcional() @IsString() @Matches(/^(?:[1-9]\d?|[1-4]\d\d|500)$/, { message: 'limit debe ser un entero de 1 a 500' }) limit?: string;
  @Opcional() @IsString() @Length(1, 200, { message: 'cursor no es válido' }) cursor?: string;
}

interface DatosSync {
  asignacionId: string;
  matriculaId?: string;
  titulo?: string;
  notaFinal?: number;
}

interface RegistroSync {
  entity: string;
  entityId: string;
  asignacionId: string;
  matriculaId?: string;
  version: number;
  eliminado: boolean;
  data: DatosSync;
  seq: number;
  actualizadoEn: string;
  actualizadoPor: string;
}

interface Conflicto {
  status: 'CONFLICT';
  entityId: string;
  baseVersion: number;
  serverVersion: number;
  serverData: Record<string, unknown>;
  serverUpdatedBy: string;
  serverUpdatedAt: string;
  conflictingFields: string[];
}

interface ResultadoOperacion {
  operationId: string;
  status: 'SYNCED' | 'CONFLICT' | 'FAILED';
  entityId: string;
  serverVersion: number | null;
  conflict?: Conflicto;
}

interface OperacionRegistrada {
  usuarioId: string;
  huella: string;
  resultado: ResultadoOperacion;
}

/** Datos en memoria de la sincronización. */
@Injectable()
export class AlmacenSincronizacionReferencia {
  readonly registros = new Map<string, RegistroSync>();
  readonly operaciones = new Map<string, OperacionRegistrada>();
  secuencia = 0;
  // La llave de los cursores cambia en cada arranque: ningún cursor sirve entre ejecuciones
  readonly llaveCursor = randomBytes(32);
}

/** Solo se guardan los campos conocidos del payload; el resto se descarta. Lo rechazado es 400. */
function leerPayload(entity: string, payload: Record<string, unknown>): DatosSync {
  if (Object.keys(payload).length > MAXIMO_CAMPOS_PAYLOAD) {
    throw invalido('payload tiene demasiados campos.');
  }
  const { asignacionId, matriculaId, titulo, notaFinal } = payload;
  if (!esUuid(asignacionId)) {
    throw invalido('payload.asignacionId debe ser un UUID.');
  }
  if (matriculaId !== undefined && !esUuid(matriculaId)) {
    throw invalido('payload.matriculaId debe ser un UUID.');
  }
  if (entity === 'calificacion' && matriculaId === undefined) {
    throw invalido('Una calificación necesita payload.matriculaId.');
  }
  if (titulo !== undefined && !(typeof titulo === 'string' && titulo.length >= 1 && titulo.length <= MAXIMO_TITULO && esTextoLibreValido(titulo))) {
    throw invalido('payload.titulo no es válido.');
  }
  if (notaFinal !== undefined && !(typeof notaFinal === 'number' && Number.isFinite(notaFinal) && notaFinal >= 0 && notaFinal <= 10)) {
    throw invalido('payload.notaFinal debe ser una nota de 0 a 10.');
  }
  const datos: DatosSync = { asignacionId };
  if (matriculaId !== undefined) datos.matriculaId = matriculaId as string;
  if (titulo !== undefined) datos.titulo = titulo as string;
  if (notaFinal !== undefined) datos.notaFinal = notaFinal as number;
  return datos;
}

function esUuid(valor: unknown): valor is string {
  return typeof valor === 'string' && isUUID(valor, 'all');
}

function huellaDe(operacion: OperacionSync, datos: DatosSync): string {
  const canonico = JSON.stringify([operacion.entity, operacion.entityId, operacion.operation, operacion.baseVersion, operacion.changedFields, datos]);
  return createHash('sha256').update(canonico).digest('hex');
}

interface OperacionLeida {
  operacion: OperacionSync;
  datos: DatosSync;
}

@Controller('sync')
class ControladorSincronizacionReferencia {
  constructor(
    private readonly almacen: AlmacenSincronizacionReferencia,
    private readonly academico: AlmacenReferencia,
  ) {}

  /** Asignaciones del docente del token (decidido con el token, nunca con lo que manda el cliente). */
  private asignacionesDe(usuario: UsuarioToken): Set<string> {
    const personas = new Set(this.academico.personasDe(usuario.id, 'DOCENTE').map((p) => p.id));
    return new Set([...this.academico.asignaciones.values()].filter((a) => personas.has(a.docenteId)).map((a) => a.id));
  }

  /** Estudiantes cuya información puede ver la cuenta: ella misma o sus representados. */
  private estudiantesDe(usuario: UsuarioToken): Set<string> {
    const visibles = new Set<string>();
    if (usuario.roles.includes('ESTUDIANTE')) {
      this.academico.personasDe(usuario.id, 'ESTUDIANTE').forEach((p) => visibles.add(p.id));
    }
    if (usuario.roles.includes('REPRESENTANTE')) {
      const propias = new Set(this.academico.personasDe(usuario.id, 'REPRESENTANTE').map((p) => p.id));
      this.academico.representaciones.filter((r) => propias.has(r.representanteId)).forEach((r) => visibles.add(r.estudianteId));
    }
    return visibles;
  }

  // ---------------- Cursor opaco ----------------

  private firma(usuarioId: string, seq: number): string {
    return createHmac('sha256', this.almacen.llaveCursor).update(`${usuarioId}:${seq}`).digest('base64url').slice(0, 22);
  }

  private cursorPara(usuarioId: string, seq: number): string {
    return Buffer.from(`${seq}.${this.firma(usuarioId, seq)}`).toString('base64url');
  }

  /** Posición del cursor; uno alterado, inventado o de otra cuenta es 400, sin explicar por qué. */
  private posicionDe(usuarioId: string, cursor: string | undefined): number {
    if (cursor === undefined) {
      return 0;
    }
    const invalidoCursor = (): ExcepcionApi => new ExcepcionApi(400, 'CURSOR_INVALIDO', 'El cursor no es válido.');
    const partes = /^[A-Za-z0-9_-]+$/.test(cursor) ? Buffer.from(cursor, 'base64url').toString('utf8').split('.') : [];
    if (partes.length !== 2 || !/^\d{1,15}$/.test(partes[0])) {
      throw invalidoCursor();
    }
    const esperada = Buffer.from(this.firma(usuarioId, Number(partes[0])));
    const recibida = Buffer.from(partes[1]);
    if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) {
      throw invalidoCursor();
    }
    return Number(partes[0]);
  }

  // ---------------- Pull ----------------

  private esVisible(usuario: UsuarioToken, registro: RegistroSync, propias: Set<string>, estudiantes: Set<string>): boolean {
    if (usuario.roles.includes('ADMIN') || (usuario.roles.includes('DOCENTE') && propias.has(registro.asignacionId))) {
      return true;
    }
    const matriculas = this.academico.matriculas.filter((m) => estudiantes.has(m.estudianteId));
    if (registro.matriculaId) {
      return matriculas.some((m) => m.id === registro.matriculaId);
    }
    const cursoId = this.academico.asignaciones.get(registro.asignacionId)?.cursoId;
    return matriculas.some((m) => m.cursoId === cursoId);
  }

  @Get('pull')
  @Roles('ADMIN', 'DOCENTE', 'ESTUDIANTE', 'REPRESENTANTE')
  pull(@UsuarioActual() usuario: UsuarioToken, @Query() filtro: FiltroSyncPull): object {
    const desde = this.posicionDe(usuario.id, filtro.cursor);
    const limite = filtro.limit ? Number(filtro.limit) : LIMITE_POR_DEFECTO;
    const propias = this.asignacionesDe(usuario);
    const estudiantes = this.estudiantesDe(usuario);
    const cambios = [...this.almacen.registros.values()]
      .filter((r) => r.seq > desde && this.esVisible(usuario, r, propias, estudiantes))
      .sort((a, b) => a.seq - b.seq)
      .slice(0, limite);
    return {
      changes: cambios.map((r) => ({
        entity: r.entity,
        entityId: r.entityId,
        operation: r.eliminado ? 'DELETE_LOGICAL' : r.version === 1 ? 'CREATE' : 'UPDATE',
        serverVersion: r.version,
        serverUpdatedAt: r.actualizadoEn,
        data: r.data,
      })),
      nextCursor: this.cursorPara(usuario.id, cambios.at(-1)?.seq ?? desde),
      schemaVersion: ESQUEMA,
    };
  }

  // ---------------- Push ----------------

  /** Revisa todo el lote antes de aplicar nada: una operación ajena deja el lote entero sin efecto. */
  private autorizar(usuario: UsuarioToken, lote: OperacionLeida[]): void {
    const propias = this.asignacionesDe(usuario);
    for (const { operacion, datos } of lote) {
      const existente = this.almacen.registros.get(operacion.entityId);
      // Asignación ajena, inventada o de un registro que pertenece a otra: el mismo 403
      if (!propias.has(datos.asignacionId) || (existente && !propias.has(existente.asignacionId))) {
        throw denegado();
      }
      if (datos.matriculaId && !this.matriculaDelCurso(datos.matriculaId, datos.asignacionId)) {
        throw denegado();
      }
    }
  }

  private matriculaDelCurso(matriculaId: string, asignacionId: string): boolean {
    const cursoId = this.academico.asignaciones.get(asignacionId)?.cursoId;
    return this.academico.matriculas.some((m) => m.id === matriculaId && m.cursoId === cursoId);
  }

  /** operationId repetido en el lote, o ya usado con otro contenido o por otra cuenta: se rechaza antes de aplicar. */
  private revisarRepeticiones(usuario: UsuarioToken, lote: OperacionLeida[]): void {
    const vistos = new Set<string>();
    for (const { operacion, datos } of lote) {
      if (vistos.has(operacion.operationId)) {
        throw invalido('operationId se repite dentro del lote.');
      }
      vistos.add(operacion.operationId);
      const previa = this.almacen.operaciones.get(operacion.operationId);
      if (previa && (previa.usuarioId !== usuario.id || previa.huella !== huellaDe(operacion, datos))) {
        throw new ExcepcionApi(422, 'OPERACION_REUTILIZADA', 'El operationId ya se usó con otro contenido.');
      }
    }
  }

  private resultado(operacion: OperacionSync, estado: ResultadoOperacion['status'], version: number | null, conflict?: Conflicto): ResultadoOperacion {
    return { operationId: operacion.operationId, status: estado, entityId: operacion.entityId, serverVersion: version, ...(conflict && { conflict }) };
  }

  private aplicar(usuario: UsuarioToken, { operacion, datos }: OperacionLeida): ResultadoOperacion {
    const actual = this.almacen.registros.get(operacion.entityId);
    if (!actual) {
      const creable = operacion.operation === 'CREATE' && operacion.baseVersion === 0;
      return creable ? this.escribir(usuario, operacion, datos, undefined) : this.resultado(operacion, 'FAILED', null);
    }
    const incoherente = actual.entity !== operacion.entity || actual.eliminado || operacion.baseVersion > actual.version;
    if (incoherente || (operacion.operation === 'CREATE' && operacion.baseVersion === actual.version)) {
      return this.resultado(operacion, 'FAILED', actual.version);
    }
    if (operacion.baseVersion < actual.version) {
      return this.resultado(operacion, 'CONFLICT', actual.version, this.conflictoDe(operacion, actual));
    }
    return this.escribir(usuario, operacion, datos, actual);
  }

  private conflictoDe(operacion: OperacionSync, actual: RegistroSync): Conflicto {
    return {
      status: 'CONFLICT',
      entityId: actual.entityId,
      baseVersion: operacion.baseVersion,
      serverVersion: actual.version,
      // Solo los datos de este registro, que el docente ya puede ver por ser el de su asignación
      serverData: { ...actual.data },
      serverUpdatedBy: actual.actualizadoPor,
      serverUpdatedAt: actual.actualizadoEn,
      conflictingFields: operacion.changedFields,
    };
  }

  private escribir(usuario: UsuarioToken, operacion: OperacionSync, datos: DatosSync, actual: RegistroSync | undefined): ResultadoOperacion {
    const version = (actual?.version ?? 0) + 1;
    this.almacen.secuencia += 1;
    this.almacen.registros.set(operacion.entityId, {
      entity: operacion.entity,
      entityId: operacion.entityId,
      asignacionId: datos.asignacionId,
      matriculaId: datos.matriculaId,
      version,
      eliminado: operacion.operation === 'DELETE_LOGICAL',
      data: { ...actual?.data, ...datos },
      seq: this.almacen.secuencia,
      actualizadoEn: new Date().toISOString(),
      actualizadoPor: usuario.id,
    });
    return this.resultado(operacion, 'SYNCED', version);
  }

  @Post('push')
  @HttpCode(200)
  @Roles('DOCENTE')
  push(@UsuarioActual() usuario: UsuarioToken, @Body() solicitud: SolicitudSyncPush, @Headers('idempotency-key') clave?: string): object {
    // La clave del lote es informativa: la idempotencia real es por operationId (cada operación se aplica una sola vez)
    if (clave !== undefined && !esUuid(clave)) {
      throw invalido('Idempotency-Key debe ser un UUID.');
    }
    const lote = solicitud.operations.map((operacion) => ({ operacion, datos: leerPayload(operacion.entity, operacion.payload) }));
    this.autorizar(usuario, lote);
    this.revisarRepeticiones(usuario, lote);

    const posicionInicial = this.almacen.secuencia;
    const results = lote.map((entrada) => this.registrar(usuario, entrada));
    const unico = results[0];
    if (results.length === 1 && unico.conflict) {
      // Operación individual en conflicto: 409 con los datos del servidor, como pide el contrato
      throw new ExcepcionConflictoVersion(unico.conflict);
    }
    return { results, nextCursor: this.cursorPara(usuario.id, posicionInicial) };
  }

  private registrar(usuario: UsuarioToken, entrada: OperacionLeida): ResultadoOperacion {
    const previa = this.almacen.operaciones.get(entrada.operacion.operationId);
    if (previa) {
      return previa.resultado;
    }
    const resultado = this.aplicar(usuario, entrada);
    this.almacen.operaciones.set(entrada.operacion.operationId, { usuarioId: usuario.id, huella: huellaDe(entrada.operacion, entrada.datos), resultado });
    return resultado;
  }
}

@Module({
  imports: [ModuloMatriculaReferencia],
  controllers: [ControladorSincronizacionReferencia],
  providers: [AlmacenSincronizacionReferencia],
})
export class ModuloSincronizacionReferencia {}
