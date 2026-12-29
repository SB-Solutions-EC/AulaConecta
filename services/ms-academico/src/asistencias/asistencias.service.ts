import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi, ExcepcionConflictoVersion } from '../comun/excepcion-api';
import { Prisma } from '../generado/prisma/client';
import { emitirFaltaRegistrada } from '../outbox/eventos';
import { circuloDe } from '../personas/circulo';
import { EstadoAsistencia, FiltroAsistencias, SolicitudAsistencia } from './solicitudes.dto';

// Asistencia por materia y justificación (RF-21, CU-14, CU-19, RF-31). Reglas del contrato:
//  - solo el DOCENTE de esa asignación registra la asistencia y es el ÚNICO que aprueba una justificación;
//  - el ESTUDIANTE dueño de la falta solo la solicita; nadie más la cambia;
//  - una falta que pasa a FALTA (sin justificar) deja un evento por representante en OUTBOX, en la misma transacción
//    (contrato en src/outbox/eventos.ts); volver a guardar una falta que ya lo era no repite el aviso.

export interface Asistencia {
  id: string;
  asignacionId: string;
  matriculaId: string;
  /** Fecha AAAA-MM-DD */
  fecha: string;
  estado: EstadoAsistencia;
  justificacion: string | null;
  estadoJustificacion: 'SOLICITADA' | 'APROBADA' | null;
  version: number;
}

const seleccion = {
  id: true,
  asignacionId: true,
  matriculaId: true,
  fecha: true,
  estado: true,
  justificacion: true,
  estadoJustificacion: true,
  version: true,
  creadoEn: true,
  actualizadoEn: true,
} as const;
type Fila = Prisma.AsistenciaGetPayload<{ select: typeof seleccion }>;

const aRespuesta = (fila: Fila): Asistencia => ({
  id: fila.id,
  asignacionId: fila.asignacionId,
  matriculaId: fila.matriculaId,
  fecha: fila.fecha.toISOString().slice(0, 10),
  estado: fila.estado,
  justificacion: fila.justificacion,
  estadoJustificacion: fila.estadoJustificacion,
  version: fila.version,
});

/** La fecha llega como AAAA-MM-DD; la columna es DATE. */
const comoFecha = (fecha: string): Date => new Date(`${fecha}T00:00:00Z`);
const aIso = (fecha: Date): string => fecha.toISOString().slice(0, 10);
const denegado = (): ExcepcionApi => new ExcepcionApi(403, 'ACCESO_DENEGADO', 'No tienes permiso para esta acción.');

@Injectable()
export class ServicioAsistencias {
  constructor(private readonly prisma: PrismaService) {}

  /** Lo que ve cada rol: el docente sus asignaciones; el estudiante y el representante, lo suyo; el admin, todo. */
  async listar(filtro: FiltroAsistencias, usuario: UsuarioToken): Promise<Asistencia[]> {
    const condiciones: Prisma.AsistenciaWhereInput[] = [];
    if (filtro.asignacionId) {
      condiciones.push({ asignacionId: filtro.asignacionId });
    }
    if (filtro.matriculaId) {
      condiciones.push({ matriculaId: filtro.matriculaId });
    }
    if (filtro.fecha) {
      condiciones.push({ fecha: comoFecha(filtro.fecha) });
    }
    if (usuario.roles.includes('ADMIN')) {
      const filas = await this.prisma.asistencia.findMany({ where: { AND: condiciones }, select: seleccion, orderBy: [{ fecha: 'asc' }, { id: 'asc' }] });
      return filas.map(aRespuesta);
    }

    const circulo = await circuloDe(this.prisma, usuario);
    const esDocente = usuario.roles.includes('DOCENTE');
    const asignacionPropia = esDocente && filtro.asignacionId
      ? (await this.prisma.asignacion.count({ where: { id: filtro.asignacionId, docente: { usuarioId: usuario.id } } })) > 0
      : false;
    let matriculaPermitida = false;
    if (filtro.matriculaId && circulo) {
      const matricula = await this.prisma.matricula.findUnique({ where: { id: filtro.matriculaId }, select: { estudianteId: true } });
      matriculaPermitida = matricula !== null && circulo.estudiantes.includes(matricula.estudianteId);
    }
    // Pedir lo ajeno responde 403 exista o no
    if (filtro.asignacionId && !asignacionPropia && !matriculaPermitida) {
      throw denegado();
    }
    if (filtro.matriculaId && !matriculaPermitida && !(filtro.asignacionId && asignacionPropia)) {
      throw denegado();
    }

    const permitidas: Prisma.AsistenciaWhereInput[] = [];
    if (esDocente) {
      permitidas.push({ asignacion: { docente: { usuarioId: usuario.id } } });
    }
    if (circulo && circulo.estudiantes.length > 0) {
      permitidas.push({ matricula: { estudianteId: { in: circulo.estudiantes } } });
    }
    if (permitidas.length === 0) {
      return [];
    }
    const filas = await this.prisma.asistencia.findMany({
      where: { AND: [...condiciones, { OR: permitidas }] },
      select: seleccion,
      orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    });
    return filas.map(aRespuesta);
  }

  /** RF-21: el docente registra; JUSTIFICADA solo la marca él y necesita un motivo. */
  async guardar(solicitud: SolicitudAsistencia, usuario: UsuarioToken): Promise<Asistencia> {
    const asignacion = await this.prisma.asignacion.findUnique({
      where: { id: solicitud.asignacionId },
      include: { docente: { select: { usuarioId: true } }, curso: { select: { anioLectivo: { select: { fechaInicio: true, fechaFin: true } } } } },
    });
    // Solo el docente de ESTA materia en ESTE curso; la identidad sale únicamente del token
    if (!asignacion || asignacion.docente.usuarioId !== usuario.id) {
      throw denegado();
    }
    const matricula = await this.prisma.matricula.findUnique({ where: { id: solicitud.matriculaId }, select: { id: true, cursoId: true, estudiante: { select: { activo: true } } } });
    if (!matricula || matricula.cursoId !== asignacion.cursoId) {
      throw new ExcepcionApi(400, 'MATRICULA_FUERA_DEL_CURSO', 'El estudiante no está matriculado en el curso de esta asignación.');
    }
    if (!matricula.estudiante.activo) {
      // Persona dada de baja: no se le registran faltas ni asistencias
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El estudiante no está activo.');
    }
    const anio = asignacion.curso.anioLectivo;
    if (solicitud.fecha < aIso(anio.fechaInicio) || solicitud.fecha > aIso(anio.fechaFin)) {
      throw new ExcepcionApi(400, 'FUERA_DEL_ANIO_LECTIVO', 'La fecha debe estar dentro del año lectivo.');
    }

    const fecha = comoFecha(solicitud.fecha);
    const anterior = await this.prisma.asistencia.findUnique({
      where: { asignacionId_matriculaId_fecha: { asignacionId: asignacion.id, matriculaId: matricula.id, fecha } },
      select: seleccion,
    });
    if (solicitud.version !== (anterior?.version ?? 0)) {
      throw this.conflicto(anterior ?? null, solicitud);
    }
    // Excepción de RF-21: una falta ya justificada solo vuelve a FALTA si el docente lo confirma
    if (anterior?.estado === 'JUSTIFICADA' && solicitud.estado === 'FALTA' && solicitud.confirmar !== true) {
      throw new ExcepcionApi(409, 'CONFIRMACION_REQUERIDA', 'Esta falta ya estaba justificada: confirma que quieres marcarla de nuevo como falta.');
    }

    const motivo = solicitud.justificacion ?? anterior?.justificacion ?? null;
    if (solicitud.estado === 'JUSTIFICADA' && !motivo) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'La justificación necesita un motivo.');
    }
    let estadoJustificacion = anterior?.estadoJustificacion ?? null;
    if (solicitud.estado === 'JUSTIFICADA') {
      estadoJustificacion = 'APROBADA';
    } else if (estadoJustificacion === 'APROBADA') {
      estadoJustificacion = null;
    }
    const datos = { estado: solicitud.estado, justificacion: motivo, estadoJustificacion };

    const guardada = await this.prisma.$transaction(async (tx) => {
      let fila: Fila;
      if (anterior) {
        // Bloqueo optimista: solo cambia si nadie la tocó desde la versión que el docente vio
        const cambiadas = await tx.asistencia.updateMany({
          where: { id: anterior.id, version: anterior.version },
          data: { ...datos, version: { increment: 1 } },
        });
        if (cambiadas.count === 0) {
          throw await this.conflictoDentro(tx, anterior.id, solicitud);
        }
        fila = await tx.asistencia.findUniqueOrThrow({ where: { id: anterior.id }, select: seleccion });
      } else {
        fila = await tx.asistencia.create({
          data: { id: solicitud.id ?? randomUUID(), asignacionId: asignacion.id, matriculaId: matricula.id, fecha, ...datos },
          select: seleccion,
        });
      }
      if (solicitud.estado === 'FALTA' && anterior?.estado !== 'FALTA') {
        await emitirFaltaRegistrada(tx, { matriculaId: matricula.id, asignacionId: asignacion.id, fecha: solicitud.fecha });
      }
      return fila;
    });
    return aRespuesta(guardada);
  }

  /** CU-19: solo el estudiante dueño de la falta pide la justificación; no cambia el estado. */
  async solicitarJustificacion(id: string, motivo: string, usuario: UsuarioToken): Promise<Asistencia> {
    const fila = await this.prisma.asistencia.findUnique({
      where: { id },
      select: { ...seleccion, matricula: { select: { estudiante: { select: { usuarioId: true } } } } },
    });
    // Ajena o inexistente: el mismo 403
    if (!fila || fila.matricula.estudiante.usuarioId !== usuario.id) {
      throw denegado();
    }
    if (fila.estado !== 'FALTA' && fila.estado !== 'ATRASO') {
      throw new ExcepcionApi(409, 'NADA_QUE_JUSTIFICAR', 'Solo se justifica una falta o un atraso.');
    }
    if (fila.estadoJustificacion === 'SOLICITADA') {
      throw new ExcepcionApi(409, 'SOLICITUD_PENDIENTE', 'Ya hay una solicitud de justificación pendiente.');
    }
    const cambiadas = await this.prisma.asistencia.updateMany({
      where: { id, version: fila.version },
      data: { justificacion: motivo, estadoJustificacion: 'SOLICITADA', version: { increment: 1 } },
    });
    if (cambiadas.count === 0) {
      throw new ExcepcionApi(409, 'CONFLICTO_VERSION', 'La asistencia cambió mientras la editabas.');
    }
    return aRespuesta(await this.prisma.asistencia.findUniqueOrThrow({ where: { id }, select: seleccion }));
  }

  private conflicto(anterior: Fila | null, solicitud: SolicitudAsistencia): ExcepcionConflictoVersion {
    const servidor = anterior ? aRespuesta(anterior) : null;
    const enviado = { estado: solicitud.estado, justificacion: solicitud.justificacion ?? null };
    const cambiados = (['estado', 'justificacion'] as const).filter((campo) => JSON.stringify(servidor?.[campo] ?? null) !== JSON.stringify(enviado[campo]));
    return new ExcepcionConflictoVersion({
      status: 'CONFLICT',
      entityId: anterior?.id ?? solicitud.id ?? `${solicitud.asignacionId}:${solicitud.matriculaId}:${solicitud.fecha}`,
      baseVersion: solicitud.version,
      serverVersion: anterior?.version ?? 0,
      serverData: servidor ? { ...servidor } : {},
      serverUpdatedBy: null,
      serverUpdatedAt: (anterior?.actualizadoEn ?? anterior?.creadoEn ?? new Date()).toISOString(),
      conflictingFields: cambiados,
    });
  }

  /** Versión dentro de la transacción: lee lo que quedó tras el cambio que ganó. */
  private async conflictoDentro(tx: Prisma.TransactionClient, id: string, solicitud: SolicitudAsistencia): Promise<ExcepcionConflictoVersion> {
    const fila = await tx.asistencia.findUniqueOrThrow({ where: { id }, select: seleccion });
    return this.conflicto(fila, solicitud);
  }
}
