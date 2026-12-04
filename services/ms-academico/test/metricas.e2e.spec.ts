import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { registroMetricas } from '../src/metricas/metricas';

// Métricas de la aplicación real (T1202-A): se mide cada petición con la ruta como patrón, y por el puerto del
// servicio (el que publica el gateway en /api/academico/*) las métricas no existen.
describe('Métricas de ms-academico (AppModule real)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('cada petición queda medida con su método, su ruta y su estado', async () => {
    await request(app.getHttpServer()).get('/health').expect(200);

    const metricas = await registroMetricas.metrics();

    expect(metricas).toMatch(/http_server_request_duration_seconds_count\{[^}]*metodo="GET"[^}]*ruta="\/health"[^}]*estado="200"[^}]*\} [1-9]/);
  });

  it('la URL real no llega a las etiquetas: ni ids ni datos de la consulta', async () => {
    const id = randomUUID();
    await request(app.getHttpServer()).get(`/no-existe/${id}?cedula=1712345678`);
    await request(app.getHttpServer()).get(`/calificaciones?matriculaId=${id}`);

    const metricas = await registroMetricas.metrics();

    expect(metricas).not.toContain(id);
    expect(metricas).not.toContain('1712345678');
    expect(metricas).toContain('ruta="sin_ruta"');
  });

  it.each(['/metrics', '/prometheus', '/actuator/prometheus'])('GET %s no existe en el puerto del servicio', async (ruta) => {
    const respuesta = await request(app.getHttpServer()).get(ruta);

    expect([401, 404]).toContain(respuesta.status);
    expect(respuesta.text).not.toContain('process_cpu_user_seconds_total');
  });
});
