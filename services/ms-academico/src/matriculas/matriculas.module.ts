import { Module } from '@nestjs/common';
import { PersonasModule } from '../personas/personas.module';
import { ServicioImportacionNomina } from './importacion.service';
import { MatriculasController } from './matriculas.controller';
import { ServicioMatriculas } from './matriculas.service';
import { RepresentacionesController } from './representaciones.controller';
import { ServicioRepresentaciones } from './representaciones.service';

@Module({
  imports: [PersonasModule],
  controllers: [MatriculasController, RepresentacionesController],
  providers: [ServicioMatriculas, ServicioRepresentaciones, ServicioImportacionNomina],
})
export class MatriculasModule {}
