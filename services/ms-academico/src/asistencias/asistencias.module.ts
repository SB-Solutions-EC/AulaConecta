import { Module } from '@nestjs/common';
import { AsistenciasController } from './asistencias.controller';
import { ServicioAsistencias } from './asistencias.service';

@Module({
  controllers: [AsistenciasController],
  providers: [ServicioAsistencias],
})
export class AsistenciasModule {}
