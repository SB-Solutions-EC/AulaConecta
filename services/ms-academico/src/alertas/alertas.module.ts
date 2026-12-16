import { Module } from '@nestjs/common';
import { AlertasController } from './alertas.controller';
import { ServicioAlertas } from './alertas.service';

@Module({
  controllers: [AlertasController],
  providers: [ServicioAlertas],
})
export class AlertasModule {}
