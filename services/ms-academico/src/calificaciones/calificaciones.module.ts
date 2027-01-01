import { Module } from '@nestjs/common';
import { CalificacionesController } from './calificaciones.controller';
import { ParametrosModule } from '../parametros/parametros.module';
import { ServicioCalificaciones } from './calificaciones.service';
import { ServicioImportacionCalificaciones } from './importacion.service';

@Module({
  imports: [ParametrosModule],
  controllers: [CalificacionesController],
  providers: [ServicioCalificaciones, ServicioImportacionCalificaciones],
})
export class CalificacionesModule {}
