import { Injectable } from '@nestjs/common';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { esCedulaValida, PATRON_TEXTO_SEGURO } from '../comun/validadores';
import { LibroValidado } from '../importacion/libro-excel';
import { FilaNomina, leerFilasNomina } from '../importacion/nomina-xlsx';
import { ServicioPersonas } from '../personas/personas.service';
import { ServicioMatriculas } from './matriculas.service';

// Importador de la nómina en Excel (RF-04, T1112-M). Cada fila es un estudiante: se crea su cuenta en
// ms-identidad, se registra la persona y se matricula en el curso. Una fila mala no detiene a las demás:
// se devuelve con su número. La clave temporal solo sale en esta respuesta, para la secretaría (CR-02).

export interface ErrorFila {
  fila: number;
  mensaje: string;
}

export interface CredencialFila {
  fila: number;
  nombreUsuario: string;
  claveTemporal: string;
  claveTemporalVence: string;
}

export interface ResultadoImportacion {
  totalFilas: number;
  importados: number;
  errores: ErrorFila[];
  credenciales: CredencialFila[];
}

const MAXIMO_TEXTO = 80;
const MINIMO_TEXTO = 2;
/** Cuentas que se crean a la vez en ms-identidad (una nómina de 400 estudiantes tarda segundos, no minutos). */
const LOTE_IMPORTACION = 10;

function textoValido(texto: string): boolean {
  return texto.length >= MINIMO_TEXTO && texto.length <= MAXIMO_TEXTO && PATRON_TEXTO_SEGURO.test(texto);
}

/** Mensaje para la fila, o null si la fila es válida. `vistas` recuerda las cédulas ya leídas del archivo. */
function revisarFila(celdas: [string, string, string], vistas: Set<string>): string | null {
  const [cedula, nombres, apellidos] = celdas;
  if (!cedula || !nombres || !apellidos) {
    return 'Faltan datos obligatorios (cédula, nombres o apellidos).';
  }
  if (!/^\d{10}$/.test(cedula) || !esCedulaValida(cedula)) {
    return 'La cédula debe tener 10 dígitos y ser válida (si Excel quitó el cero inicial, escríbelo como texto).';
  }
  if (!textoValido(nombres) || !textoValido(apellidos)) {
    return 'Nombres o apellidos con caracteres no permitidos o de longitud incorrecta.';
  }
  if (vistas.has(cedula)) {
    return 'La cédula se repite en el archivo.';
  }
  vistas.add(cedula);
  return null;
}

function mensajeDe(error: unknown): string {
  // Solo se muestra el mensaje de nuestras excepciones; los errores internos no salen a la respuesta
  return error instanceof ExcepcionApi ? error.message : 'No se pudo registrar esta fila.';
}

@Injectable()
export class ServicioImportacionNomina {
  constructor(
    private readonly prisma: PrismaService,
    private readonly personas: ServicioPersonas,
    private readonly matriculas: ServicioMatriculas,
  ) {}

  async importar(libro: LibroValidado, cursoId: string): Promise<ResultadoImportacion> {
    const curso = await this.prisma.curso.findUnique({ where: { id: cursoId }, select: { id: true } });
    if (!curso) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El curso no existe.');
    }
    const filas = leerFilasNomina(libro.contenido);
    if (filas.length === 0) {
      throw new ExcepcionApi(400, 'ARCHIVO_SIN_DATOS', 'El archivo no tiene estudiantes debajo del encabezado.');
    }

    // Primero se revisan todas las filas (sin tocar la base); luego se crean las válidas en lotes en paralelo
    const vistas = new Set<string>();
    const errores: ErrorFila[] = [];
    const validas: FilaNomina[] = [];
    for (const fila of filas) {
      const motivo = revisarFila(fila.celdas, vistas);
      if (motivo) {
        errores.push({ fila: fila.fila, mensaje: motivo });
      } else {
        validas.push(fila);
      }
    }

    const credenciales: CredencialFila[] = [];
    for (let i = 0; i < validas.length; i += LOTE_IMPORTACION) {
      const resultados = await Promise.all(validas.slice(i, i + LOTE_IMPORTACION).map((fila) => this.registrarFila(fila, cursoId)));
      for (const resultado of resultados) {
        if ('error' in resultado) {
          errores.push(resultado.error);
        } else {
          credenciales.push(resultado.credencial);
        }
      }
    }
    errores.sort((a, b) => a.fila - b.fila);
    credenciales.sort((a, b) => a.fila - b.fila);

    return { totalFilas: filas.length, importados: credenciales.length, errores, credenciales };
  }

  /** Crea la cuenta, la persona y la matrícula de una fila válida. Nunca lanza: el error queda en la fila. */
  private async registrarFila(
    fila: FilaNomina,
    cursoId: string,
  ): Promise<{ credencial: CredencialFila } | { error: ErrorFila }> {
    const [cedula, nombres, apellidos] = fila.celdas;
    try {
      const persona = await this.personas.crear({ tipo: 'ESTUDIANTE', nombres, apellidos, cedula });
      try {
        await this.matriculas.crear({ estudianteId: persona.id, cursoId });
      } catch (error) {
        // La cuenta ya existe: se avisa para que la secretaría la matricule a mano en vez de dejarla sin curso en silencio
        return { error: { fila: fila.fila, mensaje: `La cuenta se creó pero no se pudo matricular: ${mensajeDe(error)} Matricúlalo a mano.` } };
      }
      const credencial = persona.credenciales;
      return {
        credencial: {
          fila: fila.fila,
          nombreUsuario: credencial.nombreUsuario,
          claveTemporal: credencial.claveTemporal ?? '',
          claveTemporalVence: credencial.claveTemporalVence ?? '',
        },
      };
    } catch (error) {
      return { error: { fila: fila.fila, mensaje: mensajeDe(error) } };
    }
  }
}
