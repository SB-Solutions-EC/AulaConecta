import { Module } from '@nestjs/common';
import { AuditoriaController } from './auditoria.controller';
import { PlanificacionesController } from './planificaciones.controller';
import { ServicioPlanificaciones } from './planificaciones.service';

@Module({
  controllers: [PlanificacionesController, AuditoriaController],
  providers: [ServicioPlanificaciones],
})
export class PlanificacionesModule {}
