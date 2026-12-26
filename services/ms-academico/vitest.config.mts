import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC compila los decoradores con sus metadatos, que NestJS necesita para la inyección de dependencias.
export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'],
    // PostgreSQL real con Testcontainers para las pruebas que usan la base (T1104-M); necesita Docker
    globalSetup: ['./test/postgres-global.ts'],
    // Todos los archivos comparten una sola base de pruebas: en serie, una prueba que cambia un parámetro global
    // (ponderaciones, T1125-M) no afecta a las notas que calculan otros archivos al mismo tiempo.
    fileParallelism: false,
    hookTimeout: 120_000,
    // En el CI también se guardan los resultados (JUnit y JSON) para el reporte de pruebas
    reporters: process.env.CI ? ['default', 'junit', 'json'] : ['default'],
    outputFile: { junit: 'reportes/junit.xml', json: 'reportes/resultados.json' },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary', 'lcov'],
      include: ['src/**/*.ts'],
      // Generado (cliente de Prisma y cálculo copiado de packages/calculo-notas, que tiene su propia cobertura)
      exclude: ['src/main.ts', 'src/**/*.spec.ts', 'src/generado/**'],
      // Mínimo de cobertura: npm run test:cov falla si baja de aquí
      thresholds: { lines: 80, statements: 80, functions: 80, branches: 70 },
    },
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
