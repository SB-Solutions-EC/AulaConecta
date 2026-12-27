import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { Prisma } from '../generado/prisma/client';
import { SolicitudRepresentacion } from './solicitudes.dto';

// Vínculo representante–estudiante (RF-29, T1111-M). Solo la secretaría y el administrador lo registran
// (lo impone el controlador); aquí se valida que sean dos personas del tipo correcto.

export interface Representacion {
  id: string;
  estudianteId: string;
  representanteId: string;
  parentesco: string;
  version: number;
}

const seleccion = { id: true, estudianteId: true, representanteId: true, parentesco: true, version: true } as const;

@Injectable()
export class ServicioRepresentaciones {
  constructor(private readonly prisma: PrismaService) {}

  async crear(solicitud: SolicitudRepresentacion): Promise<Representacion> {
    const { estudianteId, representanteId } = solicitud;
    const [estudiante, representante] = await Promise.all([
      this.prisma.persona.findFirst({ where: { id: estudianteId, activo: true }, select: { tipo: true } }),
      this.prisma.persona.findFirst({ where: { id: representanteId, activo: true }, select: { tipo: true } }),
    ]);
    if (estudiante?.tipo !== 'ESTUDIANTE' || representante?.tipo !== 'REPRESENTANTE') {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El estudiante o el representante no existen.');
    }
    const repetida = await this.prisma.representacion.findUnique({
      where: { estudianteId_representanteId: { estudianteId, representanteId } },
      select: { id: true },
    });
    if (repetida) {
      throw new ExcepcionApi(409, 'CONFLICTO', 'La representación ya existe.');
    }
    try {
      return await this.prisma.representacion.create({
        data: { id: solicitud.id ?? randomUUID(), estudianteId, representanteId, parentesco: solicitud.parentesco },
        select: seleccion,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ExcepcionApi(409, 'CONFLICTO', 'La representación ya existe.');
      }
      throw error;
    }
  }
}
