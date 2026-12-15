// ESLint de ms-academico: las reglas recomendadas de JavaScript y de typescript-eslint (como el Taller 2.3),
// más unas pocas propias del proyecto. Se ejecuta con `npm run lint` y en el CI (ci-academico.yml).
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  // Código generado (cliente de Prisma, cálculo copiado de packages/calculo-notas) y salidas de compilación
  { ignores: ['dist/**', 'coverage/**', 'reportes/**', 'src/generado/**'] },
  {
    files: ['src/**/*.ts', 'test/**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      // Variables sin usar: error, salvo las que empiezan con _ (parámetros que exige una firma)
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      // Nunca console.log en el servicio: se usa el Logger de NestJS (los scripts de consola lo permiten abajo)
      'no-console': 'error',
      eqeqeq: ['error', 'always'],
    },
  },
  {
    // Scripts que se ejecutan a mano (datos de prueba) y pruebas: pueden escribir en la consola
    files: ['src/semilla/**/*.ts', 'test/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    // Controles de carga del Excel (T1112-A): la expresión regular rechaza a propósito los caracteres de control
    files: ['src/importacion/libro-excel.ts'],
    rules: { 'no-control-regex': 'off' },
  },
  {
    // En las pruebas se permiten los dobles con `any` y las aserciones no nulas
    files: ['test/**/*.ts', 'src/**/*.spec.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off', '@typescript-eslint/no-non-null-assertion': 'off' },
  },
);
