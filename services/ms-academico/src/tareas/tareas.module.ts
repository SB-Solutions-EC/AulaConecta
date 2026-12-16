import { Module } from '@nestjs/common';
import { TareasController } from './tareas.controller';
import { ServicioTareas } from './tareas.service';

@Module({
  controllers: [TareasController],
  providers: [ServicioTareas],
  exports: [ServicioTareas],
})
export class TareasModule {}
