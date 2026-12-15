import { crc32, deflateRawSync } from 'node:zlib';
import { celdaXlsx, letrasColumna, quitarCaracteresInvalidos, ValorCelda } from './celdas-seguras';

// Libro .xlsx mínimo y seguro para las exportaciones (T1203-A): una hoja con texto en línea y números, un estilo
// quotePrefix para el texto que parece fórmula, y nada más: sin fórmulas, macros, vínculos externos, conexiones
// de datos, hipervínculos ni DTD. Lo usa la exportación de notas (RF-26, T1203-M).

export const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PAQUETE = 'http://schemas.openxmlformats.org/package/2006/relationships';

interface Parte {
  nombre: string;
  datos: Buffer;
}

/** ZIP con cada parte comprimida (deflate), sin cifrado ni ZIP64: lo que Excel espera de un .xlsx. */
function zip(partes: Parte[]): Buffer {
  const locales: Buffer[] = [];
  const centrales: Buffer[] = [];
  let desplazamiento = 0;
  for (const { nombre, datos } of partes) {
    const nombreBytes = Buffer.from(nombre, 'utf8');
    const comprimido = deflateRawSync(datos);
    const suma = crc32(datos);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(suma, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(datos.length, 22);
    local.writeUInt16LE(nombreBytes.length, 26);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(suma, 16);
    central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(datos.length, 24);
    central.writeUInt16LE(nombreBytes.length, 28);
    central.writeUInt32LE(desplazamiento, 42);

    locales.push(local, nombreBytes, comprimido);
    centrales.push(central, nombreBytes);
    desplazamiento += local.length + nombreBytes.length + comprimido.length;
  }
  const directorio = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(partes.length, 8);
  fin.writeUInt16LE(partes.length, 10);
  fin.writeUInt32LE(directorio.length, 12);
  fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...locales, directorio, fin]);
}

/** Quita del inicio y del final los caracteres de `quitar`, sin expresiones regulares (sin retroceso, Sonar S8786). */
function recortar(texto: string, quitar: string): string {
  let inicio = 0;
  let fin = texto.length;
  while (inicio < fin && quitar.includes(texto[inicio])) {
    inicio += 1;
  }
  while (fin > inicio && quitar.includes(texto[fin - 1])) {
    fin -= 1;
  }
  return texto.slice(inicio, fin);
}

/** Nombre de hoja válido para Excel: sin \ / ? * [ ] :, sin apóstrofo al inicio o al final y de 1 a 31 caracteres. */
export function nombreHojaSeguro(nombre: string): string {
  const limpio = quitarCaracteresInvalidos(nombre).replace(/[\\/?*[\]:]/g, ' ').trim();
  const sinApostrofos = recortar(limpio, "'").trim().slice(0, 31);
  return sinApostrofos || 'Hoja1';
}

function escaparAtributo(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Libro .xlsx con una hoja; `filas[0]` suele ser el encabezado. */
export function crearLibroSeguro(nombreHoja: string, filas: ReadonlyArray<ReadonlyArray<ValorCelda>>): Buffer {
  const cuerpo = filas
    .map((celdas, i) => `<row r="${i + 1}">${celdas.map((valor, j) => celdaXlsx(`${letrasColumna(j)}${i + 1}`, valor)).join('')}</row>`)
    .join('');
  const texto = (contenido: string): Buffer => Buffer.from(contenido, 'utf8');
  return zip([
    {
      nombre: '[Content_Types].xml',
      datos: texto(
        `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
          '</Types>',
      ),
    },
    {
      nombre: '_rels/.rels',
      datos: texto(`${XML}<Relationships xmlns="${NS_PAQUETE}"><Relationship Id="rId1" Type="${NS_R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    },
    {
      nombre: 'xl/workbook.xml',
      datos: texto(`${XML}<workbook xmlns="${NS}" xmlns:r="${NS_R}"><sheets><sheet name="${escaparAtributo(nombreHojaSeguro(nombreHoja))}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    },
    {
      nombre: 'xl/_rels/workbook.xml.rels',
      datos: texto(
        `${XML}<Relationships xmlns="${NS_PAQUETE}">` +
          `<Relationship Id="rId1" Type="${NS_R}/worksheet" Target="worksheets/sheet1.xml"/>` +
          `<Relationship Id="rId2" Type="${NS_R}/styles" Target="styles.xml"/>` +
          '</Relationships>',
      ),
    },
    {
      // Estilo 0: normal. Estilo 1: quotePrefix (texto literal), para el texto que parece fórmula
      nombre: 'xl/styles.xml',
      datos: texto(
        `${XML}<styleSheet xmlns="${NS}">` +
          '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
          '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
          '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
          '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
          '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
          '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" quotePrefix="1" applyNumberFormat="1"/></cellXfs>' +
          '</styleSheet>',
      ),
    },
    { nombre: 'xl/worksheets/sheet1.xml', datos: texto(`${XML}<worksheet xmlns="${NS}"><sheetData>${cuerpo}</sheetData></worksheet>`) },
  ]);
}

/**
 * Nombre de archivo para Content-Disposition: solo letras ASCII, números, guion y punto (sin rutas, comillas
 * ni saltos de línea que permitan inyectar cabeceras), terminado en .xlsx.
 */
export function nombreArchivoSeguro(base: string): string {
  const ascii = base.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const limpio = ascii.replace(/[^A-Za-z0-9.-]+/g, '-').replace(/\.{2,}/g, '.');
  const sinBordes = recortar(limpio, '-.').slice(0, 80);
  return `${sinBordes || 'exportacion'}.xlsx`;
}
