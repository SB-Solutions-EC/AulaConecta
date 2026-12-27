import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { Prisma } from '../generado/prisma/client';
import {
  EstadoPlanificacion,
  FiltroPlanificaciones,
  SolicitudActualizarPlanificacion,
  SolicitudEstadoPlanificacion,
  SolicitudObservacion,
  SolicitudPlanificacion,
} from './solicitudes.dto';

// Planificación microcurricular ERCA (RF-09 a RF-14; T1209-M, T1210-M, T1211-M, T1214-M).
//  - La crea y edita el DOCENTE de la asignación, solo en BORRADOR o CON_OBSERVACIONES.
//  - Máquina de estados: DOCENTE BORRADOR/CON_OBSERVACIONES → EN_REVISION;
//    ADMIN (vicerrectorado) EN_REVISION → APROBADA o CON_OBSERVACIONES (esta última, con al menos una observación).
//  - Cada paso queda en la tabla de auditoría (historial, T1215-M) y usa bloqueo optimista por versión.
//  - Otro docente, el estudiante o el representante no ven nada: el mismo 404 para ajena e inexistente.

export interface SemanaPlanificacion {
  id: string;
  planificacionId: string;
  numero: number;
  inicio: string;
  fin: string;
  contenido: Record<string, unknown>;
  version: number;
}

export interface Observacion {
  id: string;
  planificacionId: string;
  autorUsuarioId: string;
  campo: string;
  texto: string;
  resuelta: boolean;
  version: number;
  creadoEn: string;
}

export interface Planificacion {
  id: string;
  asignacionId: string;
  unidad: number;
  titulo: string;
  estado: EstadoPlanificacion;
  datosInformativos: Record<string, unknown>;
  semanas: SemanaPlanificacion[];
  observaciones: Observacion[];
  enviadaEn: string | null;
  revisadaEn: string | null;
  version: number;
}

const INCLUIR = {
  semanas: { orderBy: { numero: 'asc' } },
  observaciones: { orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.PlanificacionInclude;

type FilaPlanificacion = Prisma.PlanificacionGetPayload<{ include: typeof INCLUIR }>;

const aTexto = (fecha: Date): string => fecha.toISOString().slice(0, 10);
const aFecha = (texto: string): Date => new Date(`${texto}T00:00:00Z`);

function aRespuesta(fila: FilaPlanificacion): Planificacion {
  return {
    id: fila.id,
    asignacionId: fila.asignacionId,
    unidad: fila.unidad,
    titulo: fila.titulo,
    estado: fila.estado,
    datosInformativos: fila.datosInformativos as Record<string, unknown>,
    semanas: fila.semanas.map((s) => ({
      id: s.id,
      planificacionId: s.planificacionId,
      numero: s.numero,
      inicio: aTexto(s.inicio),
      fin: aTexto(s.fin),
      contenido: s.contenido as Record<string, unknown>,
      version: s.version,
    })),
    observaciones: fila.observaciones.map((o) => ({
      id: o.id,
      planificacionId: o.planificacionId,
      autorUsuarioId: o.autorUsuarioId,
      campo: o.campo,
      texto: o.texto,
      resuelta: o.resuelta,
      version: o.version,
      creadoEn: o.creadoEn.toISOString(),
    })),
    enviadaEn: fila.enviadaEn?.toISOString() ?? null,
    revisadaEn: fila.revisadaEn?.toISOString() ?? null,
    version: fila.version,
  };
}

/** Lo que se guarda en la auditoría de cada versión: el documento completo, para poder comparar. */
const documento = (p: Planificacion): Prisma.InputJsonValue =>
  ({ titulo: p.titulo, datosInformativos: p.datosInformativos, semanas: p.semanas.map(({ numero, inicio, fin, contenido }) => ({ numero, inicio, fin, contenido })) }) as Prisma.InputJsonValue;

const noEncontrada = (): ExcepcionApi => new ExcepcionApi(404, 'NO_ENCONTRADO', 'La planificación no existe o no tienes acceso a ella.');
const conflicto = (): ExcepcionApi => new ExcepcionApi(409, 'CONFLICTO_VERSION', 'La planificación cambió mientras la editabas. Vuelve a cargarla.');
const transicionInvalida = (de: string, a: string): ExcepcionApi =>
  new ExcepcionApi(409, 'TRANSICION_INVALIDA', `No se puede pasar una planificación de ${de} a ${a}.`);

const EDITABLES: EstadoPlanificacion[] = ['BORRADOR', 'CON_OBSERVACIONES'];

@Injectable()
export class ServicioPlanificaciones {
  constructor(private readonly prisma: PrismaService) {}

  private esAdmin(usuario: UsuarioToken): boolean {
    return usuario.roles.includes('ADMIN');
  }

  /** La planificación si quien consulta es su docente o el vicerrectorado; si no, 404 (no se revela si existe). */
  private async visible(id: string, usuario: UsuarioToken): Promise<{ fila: FilaPlanificacion; esDocente: boolean }> {
    const fila = await this.prisma.planificacion.findUnique({ where: { id }, include: { ...INCLUIR, asignacion: { select: { docente: { select: { usuarioId: true } } } } } });
    if (!fila) {
      throw noEncontrada();
    }
    const esDocente = usuario.roles.includes('DOCENTE') && fila.asignacion.docente.usuarioId === usuario.id;
    if (!esDocente && !this.esAdmin(usuario)) {
      throw noEncontrada();
    }
    return { fila, esDocente };
  }

  private auditar(tx: Prisma.TransactionClient, usuario: UsuarioToken, id: string, accion: string, anterior: Planificacion | null, nueva: Planificacion) {
    const instantanea = (p: Planificacion) => ({ estado: p.estado, version: p.version, documento: documento(p) });
    return tx.auditoria.create({
      data: {
        id: randomUUID(),
        usuarioId: usuario.id,
        entidad: 'PLANIFICACION',
        registroId: id,
        accion,
        valorAnterior: anterior ? instantanea(anterior) : Prisma.DbNull,
        valorNuevo: instantanea(nueva),
      },
    });
  }

  async crear(solicitud: SolicitudPlanificacion, usuario: UsuarioToken): Promise<Planificacion> {
    const asignacion = await this.prisma.asignacion.findUnique({ where: { id: solicitud.asignacionId }, select: { docente: { select: { usuarioId: true } } } });
    if (!asignacion || !usuario.roles.includes('DOCENTE') || asignacion.docente.usuarioId !== usuario.id) {
      throw new ExcepcionApi(403, 'ACCESO_DENEGADO', 'Solo el docente de la asignación puede planificarla.');
    }
    const id = solicitud.id ?? randomUUID();
    return this.prisma.$transaction(async (tx) => {
      if (await tx.planificacion.count({ where: { asignacionId: solicitud.asignacionId, unidad: solicitud.unidad } })) {
        throw new ExcepcionApi(409, 'CONFLICTO', `Ya tienes una planificación de la unidad ${solicitud.unidad} en esta materia.`);
      }
      const creada = aRespuesta(
        await tx.planificacion.create({
          data: {
            id,
            asignacionId: solicitud.asignacionId,
            unidad: solicitud.unidad,
            titulo: solicitud.titulo,
            datosInformativos: solicitud.datosInformativos as Prisma.InputJsonValue,
          },
          include: INCLUIR,
        }),
      );
      await this.auditar(tx, usuario, id, 'CREATE', null, creada);
      return creada;
    });
  }

  /** El docente ve las de sus asignaciones; el vicerrectorado, todas (la bandeja de revisión filtra EN_REVISION). */
  async listar(filtro: FiltroPlanificaciones, usuario: UsuarioToken): Promise<Planificacion[]> {
    const where: Prisma.PlanificacionWhereInput = {
      ...(filtro.asignacionId ? { asignacionId: filtro.asignacionId } : {}),
      ...(filtro.estado ? { estado: filtro.estado } : {}),
      ...(this.esAdmin(usuario) ? {} : { asignacion: { docente: { usuarioId: usuario.id } } }),
    };
    const filas = await this.prisma.planificacion.findMany({ where, include: INCLUIR, orderBy: [{ asignacionId: 'asc' }, { unidad: 'asc' }], take: 500 });
    return filas.map(aRespuesta);
  }

  async obtener(id: string, usuario: UsuarioToken): Promise<Planificacion> {
    return aRespuesta((await this.visible(id, usuario)).fila);
  }

  async actualizar(id: string, solicitud: SolicitudActualizarPlanificacion, usuario: UsuarioToken): Promise<Planificacion> {
    const { fila, esDocente } = await this.visible(id, usuario);
    if (!esDocente) {
      throw new ExcepcionApi(403, 'ACCESO_DENEGADO', 'Solo el docente titular edita la planificación.');
    }
    if (!EDITABLES.includes(fila.estado)) {
      throw new ExcepcionApi(409, 'NO_EDITABLE', 'La planificación está en revisión o aprobada y no se puede editar.');
    }
    if (solicitud.version !== fila.version) {
      throw conflicto();
    }
    const semanas = solicitud.semanas;
    if (semanas) {
      const numeros = new Set(semanas.map((s) => s.numero));
      if (numeros.size !== semanas.length) {
        throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'Hay dos semanas con el mismo número.');
      }
      if (semanas.some((s) => s.fin < s.inicio)) {
        throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'Una semana termina antes de empezar.');
      }
      const asignacion = await this.prisma.asignacion.findUnique({
        where: { id: fila.asignacionId },
        select: { curso: { select: { anioLectivo: { select: { fechaInicio: true, fechaFin: true } } } } },
      });
      const anio = asignacion!.curso.anioLectivo;
      if (semanas.some((s) => aFecha(s.inicio) < anio.fechaInicio || aFecha(s.fin) > anio.fechaFin)) {
        throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'Una semana está fuera del año lectivo.');
      }
    }
    const anterior = aRespuesta(fila);
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.planificacion.updateMany({
        where: { id, version: fila.version },
        data: { titulo: solicitud.titulo, datosInformativos: solicitud.datosInformativos as Prisma.InputJsonValue, version: { increment: 1 } },
      });
      if (count === 0) {
        throw conflicto();
      }
      if (semanas) {
        await tx.semanaPlanificacion.deleteMany({ where: { planificacionId: id } });
        await tx.semanaPlanificacion.createMany({
          data: semanas.map((s) => ({
            id: randomUUID(),
            planificacionId: id,
            numero: s.numero,
            inicio: aFecha(s.inicio),
            fin: aFecha(s.fin),
            contenido: s.contenido as Prisma.InputJsonValue,
          })),
        });
      }
      const nueva = aRespuesta(await tx.planificacion.findUniqueOrThrow({ where: { id }, include: INCLUIR }));
      await this.auditar(tx, usuario, id, 'UPDATE', anterior, nueva);
      return nueva;
    });
  }

  async cambiarEstado(id: string, solicitud: SolicitudEstadoPlanificacion, usuario: UsuarioToken): Promise<Planificacion> {
    const { fila, esDocente } = await this.visible(id, usuario);
    const de = fila.estado;
    const a = solicitud.estado;
    if (solicitud.version !== fila.version) {
      throw conflicto();
    }

    const datos: Prisma.PlanificacionUpdateManyMutationInput = { estado: a, version: { increment: 1 } };
    let accion: string;
    if (a === 'EN_REVISION') {
      if (!esDocente) {
        throw new ExcepcionApi(403, 'ACCESO_DENEGADO', 'Solo el docente titular envía la planificación a revisión.');
      }
      if (!EDITABLES.includes(de)) {
        throw transicionInvalida(de, a);
      }
      if (fila.semanas.length === 0) {
        throw new ExcepcionApi(400, 'PLANIFICACION_INCOMPLETA', 'Agrega al menos una semana ERCA antes de enviarla a revisión.');
      }
      datos.enviadaEn = new Date();
      accion = de === 'CON_OBSERVACIONES' ? 'REENVIO' : 'ENVIO';
    } else if (a === 'APROBADA' || a === 'CON_OBSERVACIONES') {
      if (!this.esAdmin(usuario)) {
        throw new ExcepcionApi(403, 'ACCESO_DENEGADO', 'Solo el vicerrectorado aprueba o devuelve planificaciones.');
      }
      if (de !== 'EN_REVISION') {
        throw transicionInvalida(de, a);
      }
      if (a === 'CON_OBSERVACIONES' && !fila.observaciones.some((o) => !o.resuelta)) {
        throw new ExcepcionApi(400, 'SIN_OBSERVACIONES', 'Registra al menos una observación antes de devolverla al docente.');
      }
      datos.revisadaEn = new Date();
      accion = a === 'APROBADA' ? 'APROBACION' : 'DEVOLUCION';
    } else {
      throw transicionInvalida(de, a);
    }

    const anterior = aRespuesta(fila);
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.planificacion.updateMany({ where: { id, version: fila.version }, data: datos });
      if (count === 0) {
        throw conflicto();
      }
      // Al reenviar, las observaciones anteriores quedan atendidas
      if (accion === 'REENVIO') {
        await tx.observacionPlanificacion.updateMany({ where: { planificacionId: id, resuelta: false }, data: { resuelta: true, version: { increment: 1 } } });
      }
      const nueva = aRespuesta(await tx.planificacion.findUniqueOrThrow({ where: { id }, include: INCLUIR }));
      await this.auditar(tx, usuario, id, accion, anterior, nueva);
      return nueva;
    });
  }

  async observar(id: string, solicitud: SolicitudObservacion, usuario: UsuarioToken): Promise<Observacion> {
    const { fila } = await this.visible(id, usuario);
    if (!this.esAdmin(usuario)) {
      throw new ExcepcionApi(403, 'ACCESO_DENEGADO', 'Solo el vicerrectorado registra observaciones.');
    }
    if (fila.estado !== 'EN_REVISION') {
      throw new ExcepcionApi(409, 'NO_EN_REVISION', 'Solo se observan planificaciones en revisión.');
    }
    const creada = await this.prisma.observacionPlanificacion.create({
      data: { id: solicitud.id ?? randomUUID(), planificacionId: id, autorUsuarioId: usuario.id, campo: solicitud.campo, texto: solicitud.texto },
    });
    return {
      id: creada.id,
      planificacionId: creada.planificacionId,
      autorUsuarioId: creada.autorUsuarioId,
      campo: creada.campo,
      texto: creada.texto,
      resuelta: creada.resuelta,
      version: creada.version,
      creadoEn: creada.creadoEn.toISOString(),
    };
  }

  /** Historial (T1215-M): el docente titular y el vicerrectorado. */
  async historial(id: string, usuario: UsuarioToken) {
    await this.visible(id, usuario);
    const filas = await this.prisma.auditoria.findMany({ where: { entidad: 'PLANIFICACION', registroId: id }, orderBy: [{ ocurridoEn: 'asc' }, { id: 'asc' }], take: 500 });
    return filas.map((f) => ({
      id: f.id,
      entidad: f.entidad,
      entidadId: f.registroId,
      accion: f.accion,
      valorAnterior: f.valorAnterior,
      valorNuevo: f.valorNuevo,
      usuarioId: f.usuarioId,
      ocurridoEn: f.ocurridoEn.toISOString(),
    }));
  }
}
