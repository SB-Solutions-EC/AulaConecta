import { existsSync } from 'node:fs';
import { describe, expect, inject, it } from 'vitest';
import { carpetaDeReservas, reservarAnios } from './anios-lectivos';

// Los años lectivos de prueba no se eligen al azar: dos archivos que comparten la base nunca reciben el mismo año.
describe('reserva de años lectivos de prueba', () => {
  it('dos reservas intercaladas no comparten ningún año, aunque agoten su bloque y tomen otro', () => {
    const primera = reservarAnios();
    const segunda = reservarAnios();
    const vistos = new Set<number>();
    for (let i = 0; i < 350; i++) {
      for (const siguiente of [primera, segunda]) {
        const anio = siguiente();
        expect(vistos.has(anio), `el año ${anio} se repitió`).toBe(false);
        vistos.add(anio);
      }
    }
    expect(vistos.size).toBe(700);
  });

  it('los años tienen 4 dígitos también en la fecha de fin (año + 1) y no tocan los datos de prueba de 2026', () => {
    const siguiente = reservarAnios();
    for (let i = 0; i < 150; i++) {
      const anio = siguiente();
      expect(anio).toBeGreaterThan(2026);
      expect(anio + 1).toBeLessThanOrEqual(9999);
    }
  });

  it('las reservas se anotan en una carpeta propia de esta ejecución', () => {
    reservarAnios();
    expect(existsSync(carpetaDeReservas(inject('urlBaseDatos')))).toBe(true);
  });
});
