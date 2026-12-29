import { describe, expect, it } from 'vitest';
import { opcionesCliente, TIEMPO_CONSULTA_MS } from './cerradura-lider';

describe('opcionesCliente', () => {
  it('la conexión dedicada tiene keepAlive y tiempos máximos de consulta', () => {
    expect(opcionesCliente('postgresql://u:p@h:5432/db')).toMatchObject({
      connectionString: 'postgresql://u:p@h:5432/db',
      keepAlive: true,
      query_timeout: TIEMPO_CONSULTA_MS,
      statement_timeout: TIEMPO_CONSULTA_MS,
      connectionTimeoutMillis: expect.any(Number),
    });
  });
});
