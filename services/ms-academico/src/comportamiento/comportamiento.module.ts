import { Module } from '@nestjs/common';
import { ComportamientoController } from './comportamiento.controller';
import { ServicioComportamiento } from './comportamiento.service';

@Module({
  controllers: [ComportamientoController],
  providers: [ServicioComportamiento],
})
export class ComportamientoModule {}
