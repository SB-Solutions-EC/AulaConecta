import { createServer, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { registroMetricas } from './metricas';

/**
 * Servidor de métricas en un puerto propio (por defecto 9464), solo para Prometheus por la red interna.
 * Responde únicamente GET /metrics. Devuelve el servidor ya escuchando (con el puerto 0 elige uno libre).
 */
export async function iniciarServidorMetricas(puerto: number): Promise<Server> {
  const servidor = createServer((peticion, respuesta) => {
    const ruta = (peticion.url ?? '').split('?')[0];
    if (ruta !== '/metrics') {
      respuesta.writeHead(404).end();
      return;
    }
    if (peticion.method !== 'GET') {
      respuesta.writeHead(405, { Allow: 'GET' }).end();
      return;
    }
    registroMetricas
      .metrics()
      .then((cuerpo) => respuesta.writeHead(200, { 'Content-Type': registroMetricas.contentType }).end(cuerpo))
      .catch(() => respuesta.writeHead(500).end());
  });
  await new Promise<void>((listo, fallo) => {
    servidor.once('error', fallo);
    servidor.listen(puerto, listo);
  });
  return servidor;
}

export function puertoDe(servidor: Server): number {
  return (servidor.address() as AddressInfo).port;
}
