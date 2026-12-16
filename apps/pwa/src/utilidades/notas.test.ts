import { describe, expect, it } from 'vitest';
import { esTextoNota, leerNota, motivoNotaInvalida } from './notas';

describe('lectura estricta de notas tecleadas', () => {
  it('acepta notas válidas con punto o coma, y celdas vacías', () => {
    expect(leerNota('8')).toBe(8);
    expect(leerNota(' 8,5 ')).toBe(8.5);
    expect(leerNota('7.25')).toBe(7.25);
    expect(leerNota('10')).toBe(10);
    expect(leerNota('10,00')).toBe(10);
    expect(leerNota('0')).toBe(0);
    expect(leerNota(',5')).toBe(0.5);
    expect(leerNota('8.')).toBe(8);
    expect(esTextoNota('')).toBe(true);
    expect(esTextoNota('   ')).toBe(true);
  });

  it.each(['-1', '11', '10.01', '7.555', 'abc', '8a', '1e1', '0x8', '0b1', 'Infinity', 'NaN', '8,5,1', '8..5', '+8', '100', '٨', '８', ' . ', '7 5'])(
    'rechaza "%s"',
    (texto) => {
      expect(leerNota(texto)).toBeNull();
      expect(esTextoNota(texto)).toBe(false);
      expect(motivoNotaInvalida(texto)).not.toBeNull();
    },
  );

  it('explica el motivo en palabras simples', () => {
    expect(motivoNotaInvalida('-2')).toBe('La nota no puede ser negativa.');
    expect(motivoNotaInvalida('12')).toBe('La nota va de 0 a 10.');
    expect(motivoNotaInvalida('7,555')).toBe('Usa como máximo dos decimales.');
    expect(motivoNotaInvalida('ocho')).toBe('Escribe solo números, por ejemplo 8,5.');
    expect(motivoNotaInvalida('8,5')).toBeNull();
  });
});
