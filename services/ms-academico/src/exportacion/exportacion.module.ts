import { Module } from '@nestjs/common';
import { ExportacionController } from './exportacion.controller';
import { ServicioExportacion } from './exportacion.service';

@Module({
  controllers: [ExportacionController],
  providers: [ServicioExportacion],
})
export class ExportacionModule {}
