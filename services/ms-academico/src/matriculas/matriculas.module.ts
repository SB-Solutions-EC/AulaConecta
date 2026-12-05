import { Module } from '@nestjs/common';
import { MatriculasController } from './matriculas.controller';
import { ServicioMatriculas } from './matriculas.service';
import { RepresentacionesController } from './representaciones.controller';
import { ServicioRepresentaciones } from './representaciones.service';

@Module({
  controllers: [MatriculasController, RepresentacionesController],
  providers: [ServicioMatriculas, ServicioRepresentaciones],
})
export class MatriculasModule {}
