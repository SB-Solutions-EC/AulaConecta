import { Module } from '@nestjs/common';
import { CalificacionesController } from './calificaciones.controller';
import { ParametrosModule } from '../parametros/parametros.module';
import { ServicioCalificaciones } from './calificaciones.service';

@Module({
  imports: [ParametrosModule],
  controllers: [CalificacionesController],
  providers: [ServicioCalificaciones],
})
export class CalificacionesModule {}
