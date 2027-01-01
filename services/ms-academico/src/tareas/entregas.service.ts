import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../generado/prisma/client';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { emitirTareaBajaSiCruza } from '../outbox/eventos';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { circuloDe } from '../personas/circulo';
import { SolicitudEntrega, TipoTarea } from './solicitudes.dto';

// Nota y retroalimentación de cada tarea (RF-20, T1120-M). Califica solo el docente de la asignación de la
// tarea; la nota la ven ese docente, el estudiante (la suya) y su representante. El estudiante no sube
// archivos ni entrega nada por la plataforma (fuera de alcance del SRS): solo se registra la nota.

export interface Entrega {
  id: string;
  tareaId: string;
  matriculaId: string;
  nota: number;
  retroalimentacion: string | null;
  version: number;
  calificadoEn: string;
}

/** Nota reciente para el estudiante o su representante: lo que alimenta el aviso de "nueva nota". */
export interface NotaTarea extends Entrega {
  tarea: { id: string; titulo: string; tipo: TipoTarea; fechaEntrega: string };
  materia: { id: string; nombre: string };
  estudiante: { id: string; nombres: string; apellidos: string };
}

interface FilaEntrega {
  id: string;
  tareaId: string;
  matriculaId: string;
  nota: Prisma.Decimal;
  retroalimentacion: string | null;
  version: number;
  calificadoEn: Date;
}

/** Una actividad del curso vista por un estudiante (o su representante): con su nota si ya la tiene. */
export interface TareaDelEstudiante {
  id: string;
  asignacionId: string;
  periodoId: string;
  /** Número del trimestre (1 a 3), para que la PWA agrupe sin otra consulta */
  trimestre: number;
  tipo: TipoTarea;
  bloque: number | null;
  titulo: string;
  descripcion: string | null;
  fechaEntrega: string;
  enlaceRecurso: string | null;
  version: number;
  materia: { id: string; nombre: string };
  curso: { id: string; nivel: string; paralelo: string };
  estudiante: { id: string; nombres: string; apellidos: string };
  entrega: { id: string; nota: number; retroalimentacion: string | null; calificadoEn: string; version: number } | null;
}

const LIMITE_TAREAS = 300;

const aRespuesta = (fila: FilaEntrega): Entrega => ({
  id: fila.id,
  tareaId: fila.tareaId,
  matriculaId: fila.matriculaId,
  nota: fila.nota.toNumber(),
  retroalimentacion: fila.retroalimentacion,
  version: fila.version,
  calificadoEn: fila.calificadoEn.toISOString(),
});

// El mismo 403 para una tarea ajena y una inexistente: no se puede averiguar cuáles existen
const denegado = (): ExcepcionApi => new ExcepcionApi(403, 'ACCESO_DENEGADO', 'No tienes permiso para esta acción.');
const conflicto = (): ExcepcionApi => new ExcepcionApi(409, 'CONFLICTO_VERSION', 'La nota cambió mientras la editabas. Vuelve a cargarla.');

@Injectable()
export class ServicioEntregas {
  constructor(private readonly prisma: PrismaService) {}

  private tarea(id: string) {
    return this.prisma.tarea.findUnique({
      where: { id },
      select: { id: true, periodoId: true, asignacionId: true, titulo: true, asignacion: { select: { cursoId: true, docente: { select: { usuarioId: true } } } } },
    });
  }

  async calificar(tareaId: string, solicitud: SolicitudEntrega, usuario: UsuarioToken): Promise<Entrega> {
    const tarea = await this.tarea(tareaId);
    if (!tarea || !usuario.roles.includes('DOCENTE') || tarea.asignacion.docente.usuarioId !== usuario.id) {
      throw denegado();
    }
    const matricula = await this.prisma.matricula.findUnique({ where: { id: solicitud.matriculaId }, select: { cursoId: true, estudiante: { select: { activo: true } } } });
    if (!matricula || matricula.cursoId !== tarea.asignacion.cursoId) {
      throw new ExcepcionApi(400, 'MATRICULA_FUERA_DEL_CURSO', 'El estudiante no está matriculado en el curso de esta tarea.');
    }
    if (!matricula.estudiante.activo) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El estudiante no está activo.');
    }
    // RN-18: el trimestre cerrado bloquea también las notas de tareas
    const periodo = await this.prisma.periodo.findUnique({ where: { id: tarea.periodoId }, select: { cerrado: true, numero: true } });
    if (periodo?.cerrado) {
      throw new ExcepcionApi(409, 'TRIMESTRE_CERRADO', 'El trimestre está cerrado: sus notas ya no se pueden cambiar.');
    }

    const datos = {
      nota: new Prisma.Decimal(solicitud.nota),
      // Literal: el texto no se transforma; quien lo muestra lo escapa
      retroalimentacion: solicitud.retroalimentacion ?? null,
    };
    const anterior = await this.prisma.entrega.findUnique({ where: { tareaId_matriculaId: { tareaId, matriculaId: solicitud.matriculaId } } });
    if (solicitud.version !== (anterior?.version ?? 0)) {
      throw conflicto();
    }
    // Aviso al representante (RF-30) en la misma transacción que la nota
    const avisar = (tx: Prisma.TransactionClient) =>
      emitirTareaBajaSiCruza(tx, {
        matriculaId: solicitud.matriculaId,
        asignacionId: tarea.asignacionId,
        tareaId,
        tarea: tarea.titulo,
        trimestre: periodo!.numero,
        anterior: anterior?.nota.toNumber() ?? null,
        nueva: solicitud.nota,
      });
    if (!anterior) {
      try {
        const creada = await this.prisma.$transaction(async (tx) => {
          const fila = await tx.entrega.create({
            data: { id: solicitud.id ?? randomUUID(), tareaId, matriculaId: solicitud.matriculaId, ...datos },
          });
          await avisar(tx);
          return fila;
        });
        return aRespuesta(creada);
      } catch (error) {
        // Otro docente/pestaña la creó al mismo tiempo
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw conflicto();
        }
        throw error;
      }
    }
    // Bloqueo optimista: solo se actualiza si nadie la cambió desde que se leyó
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.entrega.updateMany({
        where: { id: anterior.id, version: anterior.version },
        data: { ...datos, version: { increment: 1 }, calificadoEn: new Date() },
      });
      if (count === 0) {
        throw conflicto();
      }
      await avisar(tx);
    });
    return aRespuesta(await this.prisma.entrega.findUniqueOrThrow({ where: { id: anterior.id } }));
  }

  /** El docente de la tarea ve todas; el estudiante, la suya; el representante, las de sus representados. */
  async listar(tareaId: string, usuario: UsuarioToken): Promise<Entrega[]> {
    const tarea = await this.tarea(tareaId);
    if (!tarea) {
      throw denegado();
    }
    if (usuario.roles.includes('DOCENTE') && tarea.asignacion.docente.usuarioId === usuario.id) {
      const filas = await this.prisma.entrega.findMany({ where: { tareaId }, orderBy: { id: 'asc' } });
      return filas.map(aRespuesta);
    }
    const circulo = await circuloDe(this.prisma, usuario);
    if (!circulo || circulo.estudiantes.length === 0) {
      throw denegado();
    }
    const propias = await this.prisma.matricula.findMany({
      where: { cursoId: tarea.asignacion.cursoId, estudianteId: { in: circulo.estudiantes } },
      select: { id: true },
    });
    if (propias.length === 0) {
      throw denegado();
    }
    const filas = await this.prisma.entrega.findMany({
      where: { tareaId, matriculaId: { in: propias.map((m) => m.id) } },
      orderBy: { id: 'asc' },
    });
    return filas.map(aRespuesta);
  }

  /** Notas de tareas del estudiante (las suyas) o del representante (de sus representados), la más reciente primero. */
  async misNotas(usuario: UsuarioToken): Promise<NotaTarea[]> {
    const circulo = await circuloDe(this.prisma, usuario);
    if (!circulo || circulo.estudiantes.length === 0) {
      return [];
    }
    const filas = await this.prisma.entrega.findMany({
      where: { matricula: { estudianteId: { in: circulo.estudiantes }, estado: 'ACTIVA' } },
      orderBy: [{ calificadoEn: 'desc' }, { id: 'asc' }],
      take: 100,
      include: {
        tarea: { select: { id: true, titulo: true, tipo: true, fechaEntrega: true, asignacion: { select: { materia: { select: { id: true, nombre: true } } } } } },
        matricula: { select: { estudiante: { select: { id: true, nombres: true, apellidos: true } } } },
      },
    });
    return filas.map((fila) => ({
      ...aRespuesta(fila),
      tarea: { id: fila.tarea.id, titulo: fila.tarea.titulo, tipo: fila.tarea.tipo, fechaEntrega: fila.tarea.fechaEntrega.toISOString().slice(0, 10) },
      materia: fila.tarea.asignacion.materia,
      estudiante: fila.matricula.estudiante,
    }));
  }

  /**
   * Calendario del estudiante o de sus representados: todas las actividades de sus cursos con la nota y la
   * retroalimentación de cada uno (si ya fue calificado). Una fila por actividad y estudiante.
   */
  async misTareas(usuario: UsuarioToken): Promise<TareaDelEstudiante[]> {
    const circulo = await circuloDe(this.prisma, usuario);
    if (!circulo || circulo.estudiantes.length === 0) {
      return [];
    }
    const matriculas = await this.prisma.matricula.findMany({
      where: { estudianteId: { in: circulo.estudiantes }, estado: 'ACTIVA', estudiante: { activo: true } },
      select: {
        id: true,
        cursoId: true,
        curso: { select: { id: true, nivel: true, paralelo: true } },
        estudiante: { select: { id: true, nombres: true, apellidos: true } },
      },
    });
    if (matriculas.length === 0) {
      return [];
    }
    const tareas = await this.prisma.tarea.findMany({
      where: { asignacion: { cursoId: { in: [...new Set(matriculas.map((m) => m.cursoId))] } } },
      orderBy: [{ fechaEntrega: 'desc' }, { id: 'asc' }],
      take: LIMITE_TAREAS,
      include: {
        asignacion: { select: { cursoId: true, materia: { select: { id: true, nombre: true } } } },
        periodo: { select: { numero: true } },
        entregas: {
          where: { matriculaId: { in: matriculas.map((m) => m.id) } },
          select: { id: true, matriculaId: true, nota: true, retroalimentacion: true, calificadoEn: true, version: true },
        },
      },
    });
    return tareas.flatMap((tarea) =>
      matriculas
        .filter((m) => m.cursoId === tarea.asignacion.cursoId)
        .map((m) => {
          const entrega = tarea.entregas.find((e) => e.matriculaId === m.id);
          return {
            id: tarea.id,
            asignacionId: tarea.asignacionId,
            periodoId: tarea.periodoId,
            trimestre: tarea.periodo.numero,
            tipo: tarea.tipo,
            bloque: tarea.bloque,
            titulo: tarea.titulo,
            descripcion: tarea.descripcion,
            fechaEntrega: tarea.fechaEntrega.toISOString().slice(0, 10),
            enlaceRecurso: tarea.enlaceRecurso,
            version: tarea.version,
            materia: tarea.asignacion.materia,
            curso: m.curso,
            estudiante: m.estudiante,
            entrega: entrega
              ? {
                  id: entrega.id,
                  nota: entrega.nota.toNumber(),
                  retroalimentacion: entrega.retroalimentacion,
                  calificadoEn: entrega.calificadoEn.toISOString(),
                  version: entrega.version,
                }
              : null,
          };
        }),
    );
  }
}
