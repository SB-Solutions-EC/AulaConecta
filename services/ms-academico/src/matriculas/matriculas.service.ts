import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { Prisma } from '../generado/prisma/client';
import { circuloDe } from '../personas/circulo';
import { FiltroMatriculas, SolicitudMatricula } from './solicitudes.dto';

// Matrícula individual (RF-04, T1111-M). La secretaría matricula; el estudiante y el representante
// solo ven las matrículas de su círculo (RNF-04). El código visible lo genera el servidor.

export interface Matricula {
  id: string;
  codigoMatricula: string;
  estudianteId: string;
  cursoId: string;
  /** Fecha AAAA-MM-DD */
  fechaMatricula: string;
  estado: 'ACTIVA' | 'RETIRADA';
  version: number;
}

const seleccion = { id: true, codigoMatricula: true, estudianteId: true, cursoId: true, fechaMatricula: true, estado: true, version: true } as const;
type FilaMatricula = Prisma.MatriculaGetPayload<{ select: typeof seleccion }>;
const LIMITE_LISTADO = 500;

const aRespuesta = (fila: FilaMatricula): Matricula => ({ ...fila, fechaMatricula: fila.fechaMatricula.toISOString().slice(0, 10) });
const denegado = (): ExcepcionApi => new ExcepcionApi(403, 'ACCESO_DENEGADO', 'No tienes permiso para ver estas matrículas.');
const conflicto = (mensaje: string): ExcepcionApi => new ExcepcionApi(409, 'CONFLICTO', mensaje);

@Injectable()
export class ServicioMatriculas {
  constructor(private readonly prisma: PrismaService) {}

  async listar(filtro: FiltroMatriculas, usuario: UsuarioToken): Promise<Matricula[]> {
    const circulo = await circuloDe(this.prisma, usuario);
    // Pedir a un estudiante ajeno responde 403 exista o no: no se puede averiguar quién está matriculado
    if (filtro.estudianteId && circulo && !circulo.estudiantes.includes(filtro.estudianteId)) {
      throw denegado();
    }
    const condiciones: Prisma.MatriculaWhereInput[] = [];
    if (circulo) {
      condiciones.push({ estudianteId: { in: circulo.estudiantes } });
    }
    if (filtro.cursoId) {
      condiciones.push({ cursoId: filtro.cursoId });
    }
    if (filtro.estudianteId) {
      condiciones.push({ estudianteId: filtro.estudianteId });
    }
    const filas = await this.prisma.matricula.findMany({
      where: { AND: condiciones },
      select: seleccion,
      orderBy: [{ codigoMatricula: 'asc' }],
      take: LIMITE_LISTADO,
    });
    return filas.map(aRespuesta);
  }

  async crear(solicitud: SolicitudMatricula): Promise<Matricula> {
    const { estudianteId, cursoId } = solicitud;
    const estudiante = await this.prisma.persona.findFirst({ where: { id: estudianteId, activo: true }, select: { tipo: true } });
    if (estudiante?.tipo !== 'ESTUDIANTE') {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El estudiante no existe.');
    }
    const curso = await this.prisma.curso.findUnique({ where: { id: cursoId }, select: { anioLectivoId: true, anioLectivo: { select: { nombre: true } } } });
    if (!curso) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El curso no existe.');
    }
    const repetida = await this.prisma.matricula.findUnique({ where: { estudianteId_cursoId: { estudianteId, cursoId } }, select: { id: true } });
    if (repetida) {
      throw conflicto('El estudiante ya está matriculado en ese curso.');
    }
    // Un estudiante solo puede estar en un curso por año lectivo (ni dos paralelos a la vez)
    const otroCurso = await this.prisma.matricula.findFirst({ where: { estudianteId, curso: { anioLectivoId: curso.anioLectivoId } }, select: { id: true } });
    if (otroCurso) {
      throw conflicto('El estudiante ya está matriculado en otro curso de este año lectivo.');
    }
    // Código visible AC-2026-0001: consecutivo dentro del año lectivo. Si dos altas calculan el mismo número a la
    // vez, la restricción única de codigo_matricula la rechaza y la respuesta es 409 (el cliente reintenta).
    const prefijo = `AC-${curso.anioLectivo.nombre.slice(0, 4)}-`;
    try {
      const existentes = await this.prisma.matricula.count({ where: { codigoMatricula: { startsWith: prefijo } } });
      const fila = await this.prisma.matricula.create({
        data: { id: solicitud.id ?? randomUUID(), estudianteId, cursoId, codigoMatricula: `${prefijo}${String(existentes + 1).padStart(4, '0')}` },
        select: seleccion,
      });
      return aRespuesta(fila);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw conflicto('La matrícula ya existe.');
      }
      throw error;
    }
  }

  /**
   * Matricula en un curso a estudiantes recién creados (importación, RF-04). Un conteo y un solo INSERT para
   * todo el grupo; los códigos salen consecutivos. Si falla, falla el grupo entero (no hay matrículas a medias).
   */
  async matricularLote(cursoId: string, estudianteIds: string[]): Promise<void> {
    const curso = await this.prisma.curso.findUnique({ where: { id: cursoId }, select: { anioLectivo: { select: { nombre: true } } } });
    if (!curso) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El curso no existe.');
    }
    const prefijo = `AC-${curso.anioLectivo.nombre.slice(0, 4)}-`;
    try {
      const existentes = await this.prisma.matricula.count({ where: { codigoMatricula: { startsWith: prefijo } } });
      await this.prisma.matricula.createMany({
        data: estudianteIds.map((estudianteId, indice) => ({
          id: randomUUID(),
          estudianteId,
          cursoId,
          codigoMatricula: `${prefijo}${String(existentes + indice + 1).padStart(4, '0')}`,
        })),
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw conflicto('La matrícula ya existe.');
      }
      throw error;
    }
  }
}
