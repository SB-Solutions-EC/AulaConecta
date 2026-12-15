import { Injectable } from '@nestjs/common';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { esCedulaValida, PATRON_TEXTO_SEGURO } from '../comun/validadores';
import { LibroValidado } from '../importacion/libro-excel';
import { FilaNomina, leerFilasNomina } from '../importacion/nomina-xlsx';
import { PersonaCreada, ServicioPersonas } from '../personas/personas.service';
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
/** Filas que se crean juntas: una consulta para las cédulas y un INSERT por grupo, tanto para personas como para matrículas. */
const LOTE_FILAS = 100;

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

    // Primero se revisan todas las filas (sin tocar la base); luego las válidas se crean por grupos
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
    for (let i = 0; i < validas.length; i += LOTE_FILAS) {
      const grupo = validas.slice(i, i + LOTE_FILAS);
      const altas = await this.personas.crearLote(
        grupo.map((fila) => ({ tipo: 'ESTUDIANTE', cedula: fila.celdas[0], nombres: fila.celdas[1], apellidos: fila.celdas[2] })),
      );

      const creadas: { fila: number; estudianteId: string; credencial: PersonaCreada['credenciales'] }[] = [];
      altas.forEach((alta, indice) => {
        if ('persona' in alta) {
          creadas.push({ fila: grupo[indice].fila, estudianteId: alta.persona.id, credencial: alta.persona.credenciales });
        } else {
          errores.push({ fila: grupo[indice].fila, mensaje: mensajeDe(alta.error) });
        }
      });
      if (creadas.length === 0) {
        continue;
      }

      try {
        await this.matriculas.matricularLote(cursoId, creadas.map((c) => c.estudianteId));
      } catch (error) {
        // Las cuentas ya existen: se avisa para que la secretaría las matricule a mano en vez de dejarlas sin curso en silencio
        for (const c of creadas) {
          errores.push({ fila: c.fila, mensaje: `La cuenta se creó pero no se pudo matricular: ${mensajeDe(error)} Matricúlalo a mano.` });
        }
        continue;
      }
      for (const c of creadas) {
        credenciales.push({
          fila: c.fila,
          nombreUsuario: c.credencial.nombreUsuario,
          claveTemporal: c.credencial.claveTemporal ?? '',
          claveTemporalVence: c.credencial.claveTemporalVence ?? '',
        });
      }
    }
    errores.sort((a, b) => a.fila - b.fila);
    credenciales.sort((a, b) => a.fila - b.fila);

    return { totalFilas: filas.length, importados: credenciales.length, errores, credenciales };
  }
}
