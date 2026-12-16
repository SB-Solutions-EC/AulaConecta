import { Module } from '@nestjs/common';
import { EntregasController } from './entregas.controller';
import { ServicioEntregas } from './entregas.service';
import { TareasController } from './tareas.controller';
import { ServicioTareas } from './tareas.service';

@Module({
  controllers: [TareasController, EntregasController],
  providers: [ServicioTareas, ServicioEntregas],
  exports: [ServicioTareas, ServicioEntregas],
})
export class TareasModule {}
