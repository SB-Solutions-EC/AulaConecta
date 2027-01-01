import { Module } from '@nestjs/common';
import { AlertasModule } from './alertas/alertas.module';
import { AsistenciasModule } from './asistencias/asistencias.module';
import { ComportamientoModule } from './comportamiento/comportamiento.module';
import { AsignacionesModule } from './asignaciones/asignaciones.module';
import { CacheModule } from './cache/cache.module';
import { ReportesModule } from './tableros/reportes.module';
import { CalificacionesModule } from './calificaciones/calificaciones.module';
import { ExportacionModule } from './exportacion/exportacion.module';
import { ConfiguracionAcademicaModule } from './configuracion-academica/configuracion-academica.module';
import { MatriculasModule } from './matriculas/matriculas.module';
import { MetricasModule } from './metricas/metricas.module';
import { NucleoModule } from './nucleo.module';
import { OutboxModule } from './outbox/outbox.module';
import { PersonasModule } from './personas/personas.module';
import { ParametrosModule } from './parametros/parametros.module';
import { PlanificacionesModule } from './planificaciones/planificaciones.module';
import { TareasModule } from './tareas/tareas.module';

@Module({
  imports: [NucleoModule, MetricasModule, CacheModule, ConfiguracionAcademicaModule, PersonasModule, AsignacionesModule, CalificacionesModule, ExportacionModule, ReportesModule, MatriculasModule, TareasModule, AlertasModule, PlanificacionesModule, AsistenciasModule, ComportamientoModule, ParametrosModule, OutboxModule],
})
export class AppModule {}
