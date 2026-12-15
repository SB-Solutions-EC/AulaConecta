import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

// Métricas de Prometheus de ms-academico (T1202-A, RNF-06). Se sirven en un puerto interno aparte
// (servidor-metricas.ts), nunca en el puerto que publica el gateway.

export const registroMetricas = new Registry();
registroMetricas.setDefaultLabels({ servicio: 'ms-academico' });
// Memoria, CPU, bucle de eventos y recolector de basura de Node.js
collectDefaultMetrics({ register: registroMetricas });

/** Duración de cada petición HTTP. La ruta es el patrón (/personas/:id), nunca la URL real: ni ids ni datos en las etiquetas. */
export const duracionPeticiones = new Histogram({
  name: 'http_server_request_duration_seconds',
  help: 'Duración de las peticiones HTTP de ms-academico',
  labelNames: ['metodo', 'ruta', 'estado'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [registroMetricas],
});

/** Resultado de cada consulta a la caché del tablero: acierto, fallo, error (Redis no responde) o invalidación. */
export const consultasCacheTablero = new Counter({
  name: 'aulaconecta_cache_tablero_total',
  help: 'Consultas a la caché Redis del tablero del Administrador por resultado',
  labelNames: ['resultado'] as const,
  registers: [registroMetricas],
});
