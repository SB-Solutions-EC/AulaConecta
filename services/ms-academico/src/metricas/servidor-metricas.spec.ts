import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { duracionPeticiones } from './metricas';
import { iniciarServidorMetricas, puertoDe } from './servidor-metricas';

// Servidor de métricas en su puerto interno (T1202-A): solo GET /metrics, en el formato de Prometheus
describe('iniciarServidorMetricas', () => {
  let servidor: Server;

  beforeAll(async () => {
    servidor = await iniciarServidorMetricas(0);
  });

  afterAll(async () => {
    await new Promise((listo) => servidor.close(listo));
  });

  it('elige un puerto libre con 0', () => {
    expect(puertoDe(servidor)).toBeGreaterThan(0);
  });

  it('GET /metrics responde en el formato de Prometheus con las métricas de Node.js y de las peticiones', async () => {
    duracionPeticiones.observe({ metodo: 'GET', ruta: '/health', estado: '200' }, 0.01);

    const respuesta = await request(servidor).get('/metrics').expect(200);

    expect(respuesta.headers['content-type']).toMatch(/^text\/plain/);
    expect(respuesta.text).toContain('process_cpu_user_seconds_total');
    expect(respuesta.text).toContain('nodejs_eventloop_lag_seconds');
    expect(respuesta.text).toMatch(/http_server_request_duration_seconds_count\{[^}]*ruta="\/health"[^}]*\} \d+/);
    expect(respuesta.text).toContain('servicio="ms-academico"');
  });

  it('GET /metrics?x=1 también responde (la consulta se ignora)', async () => {
    await request(servidor).get('/metrics?x=1').expect(200);
  });

  it.each(['post', 'put', 'delete'] as const)('%s /metrics responde 405', async (metodo) => {
    const respuesta = await request(servidor)[metodo]('/metrics').expect(405);

    expect(respuesta.headers.allow).toBe('GET');
  });

  it.each(['/', '/health', '/metrics/extra', '/docs'])('%s responde 404', async (ruta) => {
    await request(servidor).get(ruta).expect(404);
  });
});
