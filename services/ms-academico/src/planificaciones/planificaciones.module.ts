import { Module } from '@nestjs/common';
import { AuditoriaAcademicaModule } from '../auditoria/auditoria-academica.module';
import { AuditoriaController } from './auditoria.controller';
import { ServicioExportacionPlanificacion } from './exportacion-planificacion.service';
import { PlanificacionesController } from './planificaciones.controller';
import { ServicioPlanificaciones } from './planificaciones.service';

@Module({
  imports: [AuditoriaAcademicaModule],
  controllers: [PlanificacionesController, AuditoriaController],
  providers: [ServicioPlanificaciones, ServicioExportacionPlanificacion],
})
export class PlanificacionesModule {}
