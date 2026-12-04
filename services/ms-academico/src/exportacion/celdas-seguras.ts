// Celdas seguras para exportar a Excel o CSV (T1203-A, amenaza T-04 del modelo de amenazas).
//
// Inyección de fórmulas (CSV/Formula Injection, OWASP): si un texto que escribió un usuario empieza con =, +, -, @,
// tabulación o retorno de carro, la hoja de cálculo puede interpretarlo como fórmula al abrir el archivo:
// =HYPERLINK(...) para robar datos con un clic, o =cmd|'/C calc'!A0 (DDE) para ejecutar programas.
//
//  - Excel (.xlsx): los textos se escriben siempre como texto en línea (t="inlineStr") y NUNCA como fórmula (<f>).
//    Si además empiezan con un carácter de fórmula, la celda lleva el estilo quotePrefix: Excel lo muestra igual,
//    pero si alguien edita la celda sigue siendo texto.
//  - CSV: no hay tipos, así que el texto peligroso se precede con un apóstrofo (') y se entrecomilla si hace falta.

/** Caracteres con los que una hoja de cálculo puede empezar una fórmula (OWASP), también en su forma de ancho completo. */
export const INICIOS_DE_FORMULA: ReadonlySet<string> = new Set(['=', '+', '-', '@', '\t', '\r', '\n', '＝', '＋', '－', '＠']);

/** Valor de una celda: texto, número o vacía. */
export type ValorCelda = string | number | null | undefined;

/** Quita los caracteres que XML 1.0 no admite (controles salvo tabulación y saltos de línea, sustitutos sueltos, U+FFFE y U+FFFF). */
export function quitarCaracteresInvalidos(texto: string): string {
  let resultado = '';
  for (const caracter of texto) {
    const codigo = caracter.codePointAt(0) as number;
    const control = codigo < 0x20 && codigo !== 0x09 && codigo !== 0x0a && codigo !== 0x0d;
    const sustitutoSuelto = codigo >= 0xd800 && codigo <= 0xdfff;
    if (!control && !sustitutoSuelto && codigo !== 0xfffe && codigo !== 0xffff) {
      resultado += caracter;
    }
  }
  return resultado;
}

/** ¿Lo interpretaría una hoja de cálculo como fórmula? También mira después de los espacios iniciales. */
export function pareceFormula(texto: string): boolean {
  const sinEspacios = texto.replace(/^ +/, '');
  return INICIOS_DE_FORMULA.has(texto.charAt(0)) || INICIOS_DE_FORMULA.has(sinEspacios.charAt(0));
}

/** Celda de CSV: el texto peligroso lleva un apóstrofo delante, y se entrecomilla lo que tenga separadores o comillas. */
export function celdaCsv(valor: ValorCelda, separador = ','): string {
  if (valor === null || valor === undefined) {
    return '';
  }
  if (typeof valor === 'number') {
    return Number.isFinite(valor) ? String(valor) : '';
  }
  const limpio = quitarCaracteresInvalidos(valor);
  const seguro = pareceFormula(limpio) ? `'${limpio}` : limpio;
  const necesitaComillas = seguro.includes(separador) || /["\r\n]/.test(seguro) || /^\s|\s$/.test(seguro);
  return necesitaComillas ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/** Fila de CSV terminada en CRLF, como la escribe Excel. */
export function filaCsv(valores: ReadonlyArray<ValorCelda>, separador = ','): string {
  return `${valores.map((v) => celdaCsv(v, separador)).join(separador)}\r\n`;
}

function escaparXml(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Letras de la columna: 0 → A, 25 → Z, 26 → AA. */
export function letrasColumna(indice: number): string {
  return (indice < 26 ? '' : letrasColumna(Math.floor(indice / 26) - 1)) + String.fromCharCode(65 + (indice % 26));
}

/** Índice del estilo quotePrefix en styles.xml (ver libro-seguro.ts). */
export const ESTILO_TEXTO_LITERAL = 1;

/**
 * Celda de una hoja .xlsx. Un número finito es número; todo lo demás es texto en línea. Nunca escribe <f>.
 * Si el texto parece fórmula, la celda lleva el estilo quotePrefix (texto literal).
 */
export function celdaXlsx(referencia: string, valor: ValorCelda): string {
  if (valor === null || valor === undefined || (typeof valor === 'number' && !Number.isFinite(valor))) {
    return '';
  }
  if (typeof valor === 'number') {
    return `<c r="${referencia}"><v>${valor}</v></c>`;
  }
  const limpio = quitarCaracteresInvalidos(valor);
  const estilo = pareceFormula(limpio) ? ` s="${ESTILO_TEXTO_LITERAL}"` : '';
  return `<c r="${referencia}" t="inlineStr"${estilo}><is><t xml:space="preserve">${escaparXml(limpio)}</t></is></c>`;
}
