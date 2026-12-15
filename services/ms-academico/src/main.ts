import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { iniciarServidorMetricas } from './metricas/servidor-metricas';
import { configurarSwagger } from './swagger';

async function iniciar(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);
  const puerto = config.getOrThrow<number>('puerto');

  // No revelar la tecnología del servidor en las cabeceras.
  app.disable('x-powered-by');
  app.enableShutdownHooks();

  if (config.get<boolean>('swaggerHabilitado')) {
    configurarSwagger(app);
  }

  await app.listen(puerto);
  Logger.log(`ms-academico escuchando en el puerto ${puerto}`, 'Inicio');

  // Métricas de Prometheus en un puerto interno: el gateway solo publica el puerto del servicio (T1202-A)
  const metricasPuerto = config.getOrThrow<number>('metricasPuerto');
  if (metricasPuerto >= 0) {
    await iniciarServidorMetricas(metricasPuerto);
    Logger.log(`Métricas de Prometheus en el puerto ${metricasPuerto}`, 'Inicio');
  }
}

void iniciar();
