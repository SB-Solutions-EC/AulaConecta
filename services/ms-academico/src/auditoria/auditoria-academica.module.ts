import { Module } from '@nestjs/common';
import { ServicioAuditoriaAcademica } from './auditoria-academica.service';

@Module({
  providers: [ServicioAuditoriaAcademica],
  exports: [ServicioAuditoriaAcademica],
})
export class AuditoriaAcademicaModule {}
