import { Injectable } from '@nestjs/common';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { calcularCalificacionInmediata } from '../generado/calculo-notas';
import { LibroValidado } from '../importacion/libro-excel';
import { ServicioParametros } from '../parametros/parametros.service';
import { ServicioCalificaciones } from './calificaciones.service';
import { FilaLibro, leerLibroCalificaciones } from './libro-calificaciones';
import { SolicitudImportacionCalificaciones } from './solicitudes.dto';

// Importación del libro oficial de calificaciones (RF-27, T0111-M). La nota se recalcula en el servidor y cada
// fila se guarda con las mismas reglas que al escribirla a mano (ServicioCalificaciones.guardar). Los nombres
// solo sirven para encontrar la matrícula: no se guardan ni se escriben en los registros.

export interface FilaImportada {
  fila: number;
  nombreHoja: string;
  /** Estudiante matriculado que coincide; null si no se encontró. */
  estudiante: string | null;
  notaFinal: number | null;
  cualitativo: string | null;
  /** Nota final que traía el libro. */
  notaLibro: number | null;
  /** Nota ya registrada que se va a reemplazar. */
  notaAnterior: number | null;
  advertencia: string | null;
  error: string | null;
}

export interface ResultadoImportacionCalificaciones {
  hojas: string[];
  hoja: string | null;
  totalFilas: number;
  importados: number;
  actualizados: number;
  sinCambios: number;
  errores: { fila: number; mensaje: string }[];
  filas: FilaImportada[];
}

interface Notas {
  aportesBloque1: number[];
  aportesBloque2: number[];
  refuerzo: number | null;
  notaProyecto: number;
  notaExamen: number;
}

interface Estudiante {
  matriculaId: string;
  nombre: string;
  partes: string[];
}

/** Problema de una fila del libro: su mensaje se muestra al docente. */
class ErrorDeFila extends Error {}

/** El nombre como conjunto de palabras: sin tildes, mayúsculas ni orden (la hoja pone los apellidos primero). */
const partesDeNombre = (nombre: string): string[] =>
  nombre.normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase().split(/[^A-Z]+/).filter(Boolean).sort();

const contiene = (mayor: string[], menor: string[]): boolean => menor.every((parte) => mayor.includes(parte));

function buscarEstudiante(nombreHoja: string, estudiantes: Estudiante[]): { estudiante?: Estudiante; parcial: boolean; error?: string } {
  const partes = partesDeNombre(nombreHoja);
  const exactos = estudiantes.filter((e) => e.partes.join(' ') === partes.join(' '));
  // Sin coincidencia exacta se admite que a uno de los dos le falte un nombre, con al menos dos palabras iguales
  const candidatos = exactos.length ? exactos : estudiantes.filter((e) => Math.min(e.partes.length, partes.length) >= 2 && (contiene(e.partes, partes) || contiene(partes, e.partes)));
  if (candidatos.length === 1) {
    return { estudiante: candidatos[0], parcial: exactos.length === 0 };
  }
  return {
    parcial: false,
    error: candidatos.length ? 'El nombre coincide con más de un estudiante del curso.' : 'No hay un estudiante matriculado en el curso con ese nombre.',
  };
}

/** Número de la celda, o null si está vacía. Lanza el mensaje de la fila si no es una nota válida. */
function nota(fila: FilaLibro, columna: string): number | null {
  const texto = fila.celdas[columna];
  if (texto === undefined) {
    return null;
  }
  const valor = Number(texto.replace(',', '.'));
  if (!Number.isFinite(valor) || valor < 0 || valor > 10) {
    throw new ErrorDeFila(`La celda ${columna}${fila.fila} no es una nota de 0 a 10.`);
  }
  if (Math.abs(valor * 100 - Math.round(valor * 100)) > 1e-7) {
    throw new ErrorDeFila(`La celda ${columna}${fila.fila} tiene más de 2 decimales.`);
  }
  return Math.round(valor * 100) / 100;
}

function aportes(fila: FilaLibro, columnas: string[], promedio: string, grupo: string): number[] {
  const valores = columnas.map((c) => nota(fila, c)).filter((v): v is number => v !== null);
  if (valores.length === 0 && fila.celdas[promedio] !== undefined) {
    throw new ErrorDeFila(`El promedio de actividades ${grupo} (${promedio}${fila.fila}) no tiene notas que lo respalden.`);
  }
  return valores;
}

function notasDeFila(fila: FilaLibro): Notas {
  const notas = {
    aportesBloque1: aportes(fila, ['C', 'D', 'E', 'F', 'G'], 'H', 'individuales'),
    aportesBloque2: aportes(fila, ['I', 'J', 'K', 'L', 'M'], 'N', 'grupales'),
    refuerzo: nota(fila, 'Q'),
  };
  const notaProyecto = nota(fila, 'S');
  const notaExamen = nota(fila, 'U');
  if (notas.aportesBloque1.length === 0 && notas.aportesBloque2.length === 0 && notas.refuerzo === null) {
    throw new ErrorDeFila('La fila no tiene aportes ni refuerzo.');
  }
  if (notaProyecto === null || notaExamen === null) {
    throw new ErrorDeFila('Falta la nota del proyecto o del examen.');
  }
  return { ...notas, notaProyecto, notaExamen };
}

@Injectable()
export class ServicioImportacionCalificaciones {
  constructor(
    private readonly prisma: PrismaService,
    private readonly parametros: ServicioParametros,
    private readonly calificaciones: ServicioCalificaciones,
  ) {}

  async importar(libro: LibroValidado, solicitud: SolicitudImportacionCalificaciones, usuario: UsuarioToken): Promise<ResultadoImportacionCalificaciones> {
    const trimestre = Number(solicitud.trimestre);
    const guardar = solicitud.soloRevisar !== 'true';
    const asignacion = await this.prisma.asignacion.findUnique({
      where: { id: solicitud.asignacionId },
      include: { docente: { select: { usuarioId: true } }, curso: { select: { anioLectivoId: true } } },
    });
    if (!asignacion || asignacion.docente.usuarioId !== usuario.id) {
      throw new ExcepcionApi(403, 'ACCESO_DENEGADO', 'Solo el docente de la materia puede calificar.');
    }
    const periodo = await this.prisma.periodo.findUnique({
      where: { anioLectivoId_numero: { anioLectivoId: asignacion.curso.anioLectivoId, numero: trimestre } },
    });
    if (!periodo) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El trimestre no está configurado en el año lectivo.');
    }
    if (periodo.cerrado) {
      throw new ExcepcionApi(409, 'TRIMESTRE_CERRADO', 'El trimestre está cerrado: sus notas ya no se pueden cambiar.');
    }

    const leido = leerLibroCalificaciones(libro, solicitud.hoja);
    const resultado: ResultadoImportacionCalificaciones = { ...leido, filas: [], totalFilas: leido.filas.length, importados: 0, actualizados: 0, sinCambios: 0, errores: [] };
    if (leido.filas.length === 0) {
      return resultado;
    }

    const matriculas = await this.prisma.matricula.findMany({
      where: { cursoId: asignacion.cursoId, estado: 'ACTIVA', estudiante: { activo: true } },
      select: { id: true, estudiante: { select: { nombres: true, apellidos: true } } },
    });
    const estudiantes: Estudiante[] = matriculas.map(({ id, estudiante }) => {
      const nombre = `${estudiante.apellidos} ${estudiante.nombres}`;
      return { matriculaId: id, nombre, partes: partesDeNombre(nombre) };
    });
    const registradas = await this.prisma.calificacion.findMany({ where: { asignacionId: asignacion.id, periodoId: periodo.id } });
    const porMatricula = new Map(registradas.map((c) => [c.matriculaId, c]));
    const ponderaciones = await this.prisma.$transaction((tx) => this.parametros.ponderacionesBloqueadas(tx));

    const halladas = leido.filas.map((fila) => ({ fila, ...buscarEstudiante(fila.nombre, estudiantes) }));
    const veces = new Map<string, number>();
    for (const { estudiante } of halladas) {
      if (estudiante) {
        veces.set(estudiante.matriculaId, (veces.get(estudiante.matriculaId) ?? 0) + 1);
      }
    }

    for (const { fila, estudiante, parcial, error } of halladas) {
      const libroW = Number(fila.celdas.W);
      const notaLibro = fila.celdas.W !== undefined && Number.isFinite(libroW) ? Math.round(libroW * 100) / 100 : null;
      const salida: FilaImportada = {
        fila: fila.fila, nombreHoja: fila.nombre, estudiante: estudiante?.nombre ?? null,
        notaFinal: null, cualitativo: null, notaLibro, notaAnterior: null, advertencia: null, error: null,
      };
      resultado.filas.push(salida);
      try {
        if (!estudiante) {
          throw new ErrorDeFila(error);
        }
        if (veces.get(estudiante.matriculaId)! > 1) {
          throw new ErrorDeFila('Hay más de una fila para el mismo estudiante.');
        }
        const notas = notasDeFila(fila);
        const calculo = calcularCalificacionInmediata(notas, ponderaciones);
        salida.notaFinal = calculo.notaFinal;
        salida.cualitativo = calculo.cualitativo;
        const avisos = [
          parcial ? 'El nombre no es idéntico: comprueba que sea el mismo estudiante.' : null,
          notaLibro !== null && notaLibro !== calculo.notaFinal ? `El libro dice ${notaLibro} y con sus notas sale ${calculo.notaFinal}.` : null,
        ].filter(Boolean);
        salida.advertencia = avisos.join(' ') || null;

        const actual = porMatricula.get(estudiante.matriculaId);
        salida.notaAnterior = actual?.notaFinal?.toNumber() ?? null;
        const igual =
          actual !== undefined &&
          JSON.stringify([actual.aportesBloque1.map(Number), actual.aportesBloque2.map(Number), actual.refuerzo === null ? null : Number(actual.refuerzo), Number(actual.notaProyecto), Number(actual.notaExamen)]) ===
            JSON.stringify([notas.aportesBloque1, notas.aportesBloque2, notas.refuerzo, notas.notaProyecto, notas.notaExamen]);
        if (igual) {
          resultado.sinCambios++;
          continue;
        }
        if (guardar) {
          await this.calificaciones.guardar(
            { asignacionId: asignacion.id, matriculaId: estudiante.matriculaId, trimestre, ...notas, version: actual?.version ?? 0 },
            usuario,
          );
        }
        if (actual) {
          resultado.actualizados++;
        } else {
          resultado.importados++;
        }
      } catch (fallo) {
        // Un fallo que no es de la fila (base caída, error de programa) no se muestra como si lo fuera
        if (!(fallo instanceof ErrorDeFila) && !(fallo instanceof ExcepcionApi)) {
          throw fallo;
        }
        salida.error = fallo.message;
        resultado.errores.push({ fila: fila.fila, mensaje: salida.error });
      }
    }
    return resultado;
  }
}
