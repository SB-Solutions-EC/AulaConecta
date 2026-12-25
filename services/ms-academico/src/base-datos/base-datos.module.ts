import { Global, Module } from '@nestjs/common';
import { AuditoriaPlanificacionesService } from '../auditoria/auditoria-planificaciones.service';
import { PrismaService } from './prisma.service';

/** Acceso a db_academico para todos los módulos (Prisma Migrate, T1028-M). */
@Global()
@Module({
  providers: [PrismaService, AuditoriaPlanificacionesService],
  exports: [PrismaService, AuditoriaPlanificacionesService],
})
export class BaseDatosModule {}
