import { Module } from '@nestjs/common';
import { AsignacionesModule } from './asignaciones/asignaciones.module';
import { CacheModule } from './cache/cache.module';
import { CalificacionesModule } from './calificaciones/calificaciones.module';
import { ConfiguracionAcademicaModule } from './configuracion-academica/configuracion-academica.module';
import { MatriculasModule } from './matriculas/matriculas.module';
import { MetricasModule } from './metricas/metricas.module';
import { NucleoModule } from './nucleo.module';
import { PersonasModule } from './personas/personas.module';

@Module({
  imports: [NucleoModule, MetricasModule, CacheModule, ConfiguracionAcademicaModule, PersonasModule, AsignacionesModule, CalificacionesModule, MatriculasModule],
})
export class AppModule {}
