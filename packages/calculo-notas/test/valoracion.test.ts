import { describe, expect, it } from 'vitest';
import hojaNotas from '../casos/hoja-oficial-anonimizada.json';
import hoja from '../casos/valoracion-hoja-oficial.json';
import {
  NIVELES_LOGRO,
  calcularCalificacionInmediata,
  calcularValoracionLogros,
  nivelDeLogro,
  type EntradaCalculoNota,
  type EstudianteValoracion,
  type ValoracionLogros,
} from '../src/index';

// Valoración de logros (RF-24, T1201-A): el reporte debe coincidir con el reporte oficial del colegio (indicador I-05).
// Cada curso de casos/valoracion-hoja-oficial.json es un caso; los valores esperados los calcula
// casos/generar_casos_valoracion.py con fracciones exactas, sin compartir código con src/.

interface Caso {
  id: string;
  grupo: string;
  descripcion: string;
  casos?: string[];
  estudiantes: EstudianteValoracion[];
  esperado: ValoracionLogros;
}

const casos = hoja.casos as Caso[];

describe('Valoración de logros contra el reporte oficial (RF-24, I-05)', () => {
  it('trae todos los casos que declara', () => {
    expect(casos).toHaveLength(hoja.totalCasos);
    expect(new Set(casos.map((c) => c.id)).size).toBe(casos.length);
  });

  describe.each([...new Set(casos.map((c) => c.grupo))])('%s', (grupo) => {
    it.each(casos.filter((c) => c.grupo === grupo))('$id · $descripcion', ({ estudiantes, esperado }) => {
      expect(calcularValoracionLogros(estudiantes)).toEqual(esperado);
    });
  });

  // De punta a punta: las notas de la hoja oficial, calculadas con el paquete, dan la valoración de cada curso
  it.each(casos.filter((c) => c.casos))('$id: desde los aportes de la hoja oficial', ({ casos: ids, esperado }) => {
    const porId = new Map((hojaNotas.casos as { id: string; entrada: EntradaCalculoNota }[]).map((c) => [c.id, c.entrada]));
    const estudiantes = (ids as string[]).map((id) => calcularCalificacionInmediata(porId.get(id) as EntradaCalculoNota));

    expect(calcularValoracionLogros(estudiantes)).toEqual(esperado);
  });
});

describe('Valoración de logros: propiedades', () => {
  it('los cinco niveles, en el orden del reporte', () => {
    expect(NIVELES_LOGRO).toEqual(['DOMINAN', 'ALCANZAN', 'INICIADO', 'NO_INICIADO', 'RETIRADOS_O_SIN_NOTA']);
  });

  it.each<[number | null, boolean, string]>([
    [10, false, 'DOMINAN'],
    [9, false, 'DOMINAN'],
    [8.99, false, 'ALCANZAN'],
    [7, false, 'ALCANZAN'],
    [6.99, false, 'INICIADO'],
    [4.01, false, 'INICIADO'],
    [4, false, 'NO_INICIADO'],
    [0, false, 'NO_INICIADO'],
    [null, false, 'RETIRADOS_O_SIN_NOTA'],
    [Number.NaN, false, 'RETIRADOS_O_SIN_NOTA'],
    [9.5, true, 'RETIRADOS_O_SIN_NOTA'],
  ])('nota %s (retirado: %s) → %s', (nota, retirado, nivel) => {
    expect(nivelDeLogro(nota, retirado)).toBe(nivel);
  });

  it('las cantidades suman el total en todos los casos', () => {
    for (const { estudiantes } of casos) {
      const { niveles, total } = calcularValoracionLogros(estudiantes);

      expect(NIVELES_LOGRO.reduce((suma, nivel) => suma + niveles[nivel].cantidad, 0)).toBe(total);
    }
  });

  // Todas las formas de repartir de 1 a 40 estudiantes en dos niveles: el porcentaje entero, contra enteros
  it('el porcentaje redondea desde ,5 hacia arriba para cualquier cantidad y total hasta 40', () => {
    for (let total = 1; total <= 40; total++) {
      for (let cantidad = 0; cantidad <= total; cantidad++) {
        const estudiantes = [...Array(cantidad).fill({ notaFinal: 9.5, requiereRefuerzo: false }), ...Array(total - cantidad).fill({ notaFinal: 8, requiereRefuerzo: false })];
        // 100·c/t es exacto en coma flotante cuando termina en ,5 (t ≤ 40), así que esta cuenta es exacta
        const esperado = Math.floor((100 * cantidad) / total + 0.5);

        expect(calcularValoracionLogros(estudiantes).niveles.DOMINAN.porcentaje, `${cantidad} de ${total}`).toBe(esperado);
      }
    }
  });
});
