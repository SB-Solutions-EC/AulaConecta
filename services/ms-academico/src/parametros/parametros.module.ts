import { Module } from '@nestjs/common';
import { ParametrosController } from './parametros.controller';
import { ServicioParametros } from './parametros.service';

@Module({
  controllers: [ParametrosController],
  providers: [ServicioParametros],
  exports: [ServicioParametros],
})
export class ParametrosModule {}
