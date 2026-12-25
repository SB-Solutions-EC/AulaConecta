import { createHash } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inject } from 'vitest';

// Los archivos de prueba corren en paralelo y comparten la base de Testcontainers, donde el nombre del año lectivo
// ("2101-2102") es único. Elegir el año al azar choca de vez en cuando (409 «El registro ya existe»), así que cada
// archivo reserva un bloque propio de años: la reserva es un mkdir, que es atómico entre procesos, y no depende del azar.

const PRIMER_ANIO = 2100; // los datos de prueba (2026-2027) quedan por debajo
const ANIOS_POR_BLOQUE = 100;
const BLOQUES = 78; // hasta el año 9899: las fechas de fin (año + 1) siguen teniendo 4 dígitos

/** Carpeta donde se anotan los bloques tomados en esta ejecución; el puerto de la base es distinto en cada una. */
export function carpetaDeReservas(urlBaseDatos: string): string {
  return join(tmpdir(), `aulaconecta-anios-${createHash('sha256').update(urlBaseDatos).digest('hex').slice(0, 16)}`);
}

export function liberarReservas(urlBaseDatos: string): void {
  rmSync(carpetaDeReservas(urlBaseDatos), { recursive: true, force: true });
}

function tomarBloque(carpeta: string): number {
  mkdirSync(carpeta, { recursive: true });
  for (let bloque = 0; bloque < BLOQUES; bloque++) {
    try {
      mkdirSync(join(carpeta, String(bloque)));
      return PRIMER_ANIO + bloque * ANIOS_POR_BLOQUE;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  throw new Error(`Se agotaron los ${BLOQUES} bloques de años de prueba: reinicia vitest (en modo watch cada re-ejecución toma uno)`);
}

/**
 * Devuelve un generador de años que ningún otro archivo de prueba de esta ejecución va a usar. Cuando el archivo agota
 * su bloque toma otro libre: los hay que crean un año por prueba y necesitan varios.
 */
export function reservarAnios(): () => number {
  const carpeta = carpetaDeReservas(inject('urlBaseDatos'));
  let siguiente = tomarBloque(carpeta);
  let usados = 0;
  return () => {
    if (usados === ANIOS_POR_BLOQUE) {
      siguiente = tomarBloque(carpeta);
      usados = 0;
    }
    return siguiente + usados++;
  };
}
