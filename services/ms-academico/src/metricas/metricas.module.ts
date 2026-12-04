import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { MetricasMiddleware } from './metricas.middleware';

/** Mide todas las peticiones del servicio (T1202-A). Las métricas se leen en el puerto interno, no aquí. */
@Module({})
export class MetricasModule implements NestModule {
  configure(consumidor: MiddlewareConsumer): void {
    consumidor.apply(MetricasMiddleware).forRoutes('{*ruta}');
  }
}
