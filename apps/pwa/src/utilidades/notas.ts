// Lectura estricta de una nota tecleada por el docente (0 a 10, hasta 2 decimales, punto o coma).
// Number() solo no basta: aceptaría "1e1" (10), "0x8" (8), "0b1" (1) o "7.555", que el servidor rechaza.

const FORMATO_NOTA = /^(?:\d{1,2}(?:[.,]\d{0,2})?|[.,]\d{1,2})$/;

/** Nota como número, o `null` si la celda está vacía o el texto no es una nota válida. */
export function leerNota(texto: string): number | null {
  const limpio = texto.trim();
  if (!limpio || !FORMATO_NOTA.test(limpio)) {
    return null;
  }
  const valor = Number(limpio.replace(',', '.'));
  return Number.isFinite(valor) && valor >= 0 && valor <= 10 ? valor : null;
}

/** Una celda vacía es válida (aún sin nota); con texto, debe ser una nota de 0 a 10 con hasta 2 decimales. */
export function esTextoNota(texto: string): boolean {
  return texto.trim() === '' || leerNota(texto) !== null;
}

/** Explica en palabras simples por qué el texto no es una nota, o `null` si está bien. */
export function motivoNotaInvalida(texto: string): string | null {
  const limpio = texto.trim();
  if (!limpio || leerNota(limpio) !== null) {
    return null;
  }
  if (/^-/.test(limpio)) {
    return 'La nota no puede ser negativa.';
  }
  if (/^\d+(?:[.,]\d+)?$/.test(limpio)) {
    return /[.,]\d{3,}$/.test(limpio) ? 'Usa como máximo dos decimales.' : 'La nota va de 0 a 10.';
  }
  return 'Escribe solo números, por ejemplo 8,5.';
}
