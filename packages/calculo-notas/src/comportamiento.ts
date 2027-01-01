// Cálculo del comportamiento (RF-22), igual que la hoja «Registro de comportamiento» del colegio: nueve
// indicadores (cuatro cognitivos y cinco sociales) que valen Siempre 4, Frecuentemente 3, Ocasionalmente 2 y
// Nunca 1. La nota es la suma sobre 36 llevada a 10 (suma × 10 ÷ 36), truncada a dos decimales, y de ella salen
// el cualitativo (A+ a F-) y su descripción.
// Es el mismo código en la PWA (vista inmediata) y en ms-academico (cálculo oficial al guardar).

export type EscalaComportamiento = 'SIEMPRE' | 'FRECUENTEMENTE' | 'OCASIONALMENTE' | 'NUNCA';

export type ClaveIndicadorComportamiento =
  | 'cog1'
  | 'cog2'
  | 'cog3'
  | 'cog4'
  | 'soc1'
  | 'soc2'
  | 'soc3'
  | 'soc4'
  | 'soc5';

export type IndicadoresComportamiento = Partial<Record<ClaveIndicadorComportamiento, EscalaComportamiento>>;

export type CualitativoComportamiento = 'A+' | 'A-' | 'B+' | 'B-' | 'C+' | 'C-' | 'E+' | 'E-' | 'F+' | 'F-';

export interface TramoCualitativoComportamiento {
  min: number;
  cualitativo: CualitativoComportamiento;
  descripcion: string;
}

export interface ResultadoCalculoComportamiento {
  completados: number;
  total: number;
  completo: boolean;
  nota: number | null;
  cualitativo: CualitativoComportamiento | null;
  descripcion: string | null;
}

export const CLAVES_INDICADORES_COMPORTAMIENTO: ReadonlyArray<ClaveIndicadorComportamiento> = [
  'cog1',
  'cog2',
  'cog3',
  'cog4',
  'soc1',
  'soc2',
  'soc3',
  'soc4',
  'soc5',
];

export const PUNTAJE_POR_ESCALA: Readonly<Record<EscalaComportamiento, number>> = {
  SIEMPRE: 4,
  FRECUENTEMENTE: 3,
  OCASIONALMENTE: 2,
  NUNCA: 1,
};

/** De mayor a menor: el cualitativo es el del primer tramo cuyo mínimo alcanza la nota ya truncada. */
export const TRAMOS_CUALITATIVOS_COMPORTAMIENTO: ReadonlyArray<TramoCualitativoComportamiento> = [
  { min: 10, cualitativo: 'A+', descripcion: 'Transforma los desacuerdos en oportunidades de crecimiento y cooperación' },
  { min: 9, cualitativo: 'A-', descripcion: 'Transforma los desacuerdos en oportunidades de crecimiento y cooperación' },
  { min: 8, cualitativo: 'B+', descripcion: 'Se involucra y participa en iniciativas que favorecen la convivencia pacífica' },
  { min: 7, cualitativo: 'B-', descripcion: 'Se involucra y participa en iniciativas que favorecen la convivencia pacífica' },
  { min: 6, cualitativo: 'C+', descripcion: 'Demuestra habilidades para llegar a acuerdos y asumir compromisos' },
  { min: 5, cualitativo: 'C-', descripcion: 'Demuestra habilidades para llegar a acuerdos y asumir compromisos' },
  { min: 4, cualitativo: 'E+', descripcion: 'Muestra limitaciones para llegar a acuerdos y asumir compromisos' },
  { min: 3, cualitativo: 'E-', descripcion: 'Muestra limitaciones para llegar a acuerdos y asumir compromisos' },
  { min: 2, cualitativo: 'F+', descripcion: 'Requiere acompañamiento comportamental' },
  { min: 0, cualitativo: 'F-', descripcion: 'Requiere acompañamiento comportamental' },
];

/**
 * Nota, cualitativo y descripción de los indicadores marcados. Solo es una evaluación oficial cuando
 * `completo` es verdadero (los nueve indicadores): con menos es una vista previa y el servidor no la guarda.
 */
export function calcularComportamiento(indicadores: IndicadoresComportamiento): ResultadoCalculoComportamiento {
  let suma = 0;
  let completados = 0;

  for (const clave of CLAVES_INDICADORES_COMPORTAMIENTO) {
    const valor = indicadores[clave];
    if (valor) {
      suma += PUNTAJE_POR_ESCALA[valor];
      completados += 1;
    }
  }

  const total = CLAVES_INDICADORES_COMPORTAMIENTO.length;
  if (completados === 0) {
    return { completados: 0, total, completo: false, nota: null, cualitativo: null, descripcion: null };
  }

  // suma × 10 ÷ (4 × marcados), en centésimas enteras para que la coma flotante no recorte valores exactos.
  // Con los nueve marcados es la fórmula de la hoja (suma × 10 ÷ 36); con menos, la vista previa.
  const nota = Math.floor((suma * 250) / completados) / 100;
  // El último tramo empieza en 0 y la nota nunca es negativa: siempre hay un tramo
  const tramo = TRAMOS_CUALITATIVOS_COMPORTAMIENTO.find((t) => nota >= t.min) as TramoCualitativoComportamiento;

  return {
    completados,
    total,
    completo: completados === total,
    nota,
    cualitativo: tramo.cualitativo,
    descripcion: tramo.descripcion,
  };
}
