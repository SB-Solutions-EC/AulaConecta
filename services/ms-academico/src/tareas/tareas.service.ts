import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { circuloDe } from '../personas/circulo';
import { FiltroTareas, SolicitudTarea, TipoTarea } from './solicitudes.dto';

// Tareas, pruebas y proyectos con fecha de entrega (RF-19, T1119-M). Crear es solo del docente de la
// asignación; ver, del docente y de los estudiantes y representantes del curso. Todo se decide con el
// usuario del token, nunca con lo que manda el cliente.

export interface Tarea {
  id: string;
  asignacionId: string;
  periodoId: string;
  tipo: TipoTarea;
  bloque: number | null;
  titulo: string;
  descripcion: string | null;
  fechaEntrega: string;
  enlaceRecurso: string | null;
  version: number;
}

interface FilaTarea {
  id: string;
  asignacionId: string;
  periodoId: string;
  tipo: TipoTarea;
  bloque: number | null;
  titulo: string;
  descripcion: string | null;
  fechaEntrega: Date;
  enlaceRecurso: string | null;
  version: number;
}

/** AAAA-MM-DD → fecha a medianoche UTC, que es como Prisma guarda una columna DATE. */
const aFecha = (texto: string): Date => new Date(`${texto}T00:00:00Z`);
const aTexto = (fecha: Date): string => fecha.toISOString().slice(0, 10);

const aRespuesta = (fila: FilaTarea): Tarea => ({ ...fila, fechaEntrega: aTexto(fila.fechaEntrega) });

// El mismo 403 para una asignación ajena y una inexistente: no se puede averiguar cuáles existen
const denegado = (): ExcepcionApi => new ExcepcionApi(403, 'ACCESO_DENEGADO', 'No tienes permiso para esta acción.');

@Injectable()
export class ServicioTareas {
  constructor(private readonly prisma: PrismaService) {}

  async crear(solicitud: SolicitudTarea, usuario: UsuarioToken): Promise<Tarea> {
    const asignacion = await this.prisma.asignacion.findUnique({
      where: { id: solicitud.asignacionId },
      select: { id: true, docente: { select: { usuarioId: true } }, curso: { select: { anioLectivoId: true } } },
    });
    if (!asignacion || !usuario.roles.includes('DOCENTE') || asignacion.docente.usuarioId !== usuario.id) {
      throw denegado();
    }
    const periodo = await this.prisma.periodo.findUnique({ where: { id: solicitud.periodoId } });
    if (!periodo || periodo.anioLectivoId !== asignacion.curso.anioLectivoId) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El trimestre no es del año lectivo del curso.');
    }
    if (periodo.cerrado) {
      throw new ExcepcionApi(409, 'TRIMESTRE_CERRADO', 'El trimestre está cerrado: no se pueden crear tareas en él.');
    }
    const entrega = aFecha(solicitud.fechaEntrega);
    if (entrega < periodo.fechaInicio || entrega > periodo.fechaFin) {
      throw new ExcepcionApi(400, 'FUERA_DEL_TRIMESTRE', 'La fecha de entrega debe estar dentro del trimestre.');
    }
    const id = solicitud.id ?? randomUUID();
    if (await this.prisma.tarea.count({ where: { id } })) {
      throw new ExcepcionApi(409, 'CONFLICTO', 'La tarea ya existe.');
    }
    const creada = await this.prisma.tarea.create({
      data: {
        id,
        asignacionId: asignacion.id,
        periodoId: periodo.id,
        tipo: solicitud.tipo,
        bloque: solicitud.bloque ?? null,
        // Literal: el texto no se transforma; quien lo muestra lo escapa
        titulo: solicitud.titulo,
        descripcion: solicitud.descripcion ?? null,
        fechaEntrega: entrega,
        enlaceRecurso: solicitud.enlaceRecurso ?? null,
      },
    });
    return aRespuesta(creada);
  }

  /** Calendario de una asignación: su docente y los estudiantes y representantes del curso. */
  async listar(filtro: FiltroTareas, usuario: UsuarioToken): Promise<Tarea[]> {
    const asignacion = await this.prisma.asignacion.findUnique({
      where: { id: filtro.asignacionId },
      select: { cursoId: true, docente: { select: { usuarioId: true } } },
    });
    if (!asignacion || !(await this.puedeVer(asignacion, usuario))) {
      throw denegado();
    }
    const filas = await this.prisma.tarea.findMany({
      where: { asignacionId: filtro.asignacionId },
      orderBy: [{ fechaEntrega: 'asc' }, { id: 'asc' }],
    });
    return filas.map(aRespuesta);
  }

  private async puedeVer(asignacion: { cursoId: string; docente: { usuarioId: string | null } }, usuario: UsuarioToken): Promise<boolean> {
    if (usuario.roles.includes('DOCENTE') && asignacion.docente.usuarioId === usuario.id) {
      return true;
    }
    // Estudiante (él mismo) o representante (sus representados) con matrícula activa en el curso
    const circulo = await circuloDe(this.prisma, usuario);
    if (!circulo || circulo.estudiantes.length === 0) {
      return false;
    }
    const enElCurso = await this.prisma.matricula.count({
      where: { cursoId: asignacion.cursoId, estudianteId: { in: circulo.estudiantes }, estado: 'ACTIVA' },
    });
    return enElCurso > 0;
  }
}
