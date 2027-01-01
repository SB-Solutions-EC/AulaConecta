import { Module } from '@nestjs/common';
import { ControladorReportes } from './reportes.controller';
import { ServicioReportes } from './reportes.service';

@Module({
  controllers: [ControladorReportes],
  providers: [ServicioReportes],
})
export class ReportesModule {}
