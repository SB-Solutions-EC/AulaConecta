import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { Prisma, PrismaClient, type Auditoria } from '../generado/prisma/client';
import { PrismaService } from '../base-datos/prisma.service';

export type EstadoAuditablePlanificacion =
  | 'BORRADOR'
  | 'EN_REVISION'
  | 'APROBADA'
  | 'CON_OBSERVACIONES';

export interface InstantaneaPlanificacion {
  estado: EstadoAuditablePlanificacion;
  version: number;
  documento: Prisma.InputJsonValue;
}

export interface SolicitudAuditoriaPlanificacion {
  planificacionId: string;
  usuarioId: string;
  anterior: InstantaneaPlanificacion;
  nueva: InstantaneaPlanificacion;
}

type ClienteAuditoria = Pick<PrismaClient, 'auditoria'>;

@Injectable()
export class AuditoriaPlanificacionesService {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: ClienteAuditoria,
  ) {}

  public async registrarCambioAprobado(
    solicitud: SolicitudAuditoriaPlanificacion,
  ): Promise<Auditoria> {
    const { anterior, nueva } = solicitud;
    if (
      (anterior.estado !== 'EN_REVISION' && anterior.estado !== 'APROBADA') ||
      nueva.estado !== 'APROBADA'
    ) {
      throw new ConflictException(
        'La auditoría de planificación requiere una aprobación o un cambio que conserve el estado APROBADA.',
      );
    }
    if (nueva.version !== anterior.version + 1) {
      throw new ConflictException('La versión auditada debe avanzar exactamente una vez.');
    }
    if (
      anterior.estado === 'APROBADA' &&
      isDeepStrictEqual(anterior.documento, nueva.documento)
    ) {
      throw new BadRequestException('No se puede auditar un cambio sin diferencias en el documento.');
    }

    return this.prisma.auditoria.create({
      data: {
        id: randomUUID(),
        usuarioId: solicitud.usuarioId,
        entidad: 'PLANIFICACION',
        registroId: solicitud.planificacionId,
        accion: anterior.estado === 'EN_REVISION' ? 'APROBACION' : 'CAMBIO_APROBADA',
        valorAnterior: {
          estado: anterior.estado,
          version: anterior.version,
          documento: anterior.documento,
        },
        valorNuevo: {
          estado: nueva.estado,
          version: nueva.version,
          documento: nueva.documento,
        },
      },
    });
  }

  public consultarCambios(planificacionId: string): Promise<Auditoria[]> {
    return this.prisma.auditoria.findMany({
      where: { entidad: 'PLANIFICACION', registroId: planificacionId },
      orderBy: [{ ocurridoEn: 'asc' }, { id: 'asc' }],
    });
  }
}
