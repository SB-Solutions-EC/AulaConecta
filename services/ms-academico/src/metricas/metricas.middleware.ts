import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { duracionPeticiones } from './metricas';

/** Mide cada petición al terminar, con la ruta como patrón; una ruta que no existe queda como «sin_ruta». */
@Injectable()
export class MetricasMiddleware implements NestMiddleware {
  use(peticion: Request, respuesta: Response, siguiente: NextFunction): void {
    const fin = duracionPeticiones.startTimer();
    respuesta.on('finish', () => {
      const patron = (peticion.route as { path?: unknown } | undefined)?.path;
      const ruta = typeof patron === 'string' ? `${peticion.baseUrl}${patron}` : 'sin_ruta';
      fin({ metodo: peticion.method, ruta, estado: String(respuesta.statusCode) });
    });
    siguiente();
  }
}
