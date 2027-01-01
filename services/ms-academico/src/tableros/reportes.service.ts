import { Injectable } from '@nestjs/common';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { CacheTablero } from '../cache/cache-tablero.service';
import { aRespuesta, conPeriodo } from '../calificaciones/calificaciones.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { calcularCalificacionInmediata, calcularValoracionLogros, obtenerEstandarDesdeCualitativo, truncarADosDecimales } from '../generado/calculo-notas';

// Reportes y tableros (RF-23, RF-24, RF-25, RF-28, RF-38). Los niveles y promedios salen de
// packages/calculo-notas; el acceso lo prueba la suite de reportes por rol (T1130-A).

/** Materias por debajo de esta nota generan alerta (RF-28). */
const NOTA_MINIMA = 7;

const denegado = (): ExcepcionApi => new ExcepcionApi(403, 'ACCESO_DENEGADO', 'No tienes permiso para ver este reporte.');

/** Promedio truncado a 2 decimales, sumando en centésimas para no depender de la coma flotante; 0 sin notas. */
const promedio = (notas: number[]): number =>
  notas.length ? Math.trunc(notas.reduce((suma, nota) => suma + Math.round(nota * 100), 0) / notas.length) / 100 : 0;

/** Porcentaje de registros que no son falta: el atraso y la falta justificada no restan. 0 sin registros. */
const asistencia = (filas: { estado: string; _count: number }[]): number => {
  const total = filas.reduce((suma, f) => suma + f._count, 0);
  const faltas = filas.find((f) => f.estado === 'FALTA')?._count ?? 0;
  return total ? truncarADosDecimales(((total - faltas) * 100) / total) : 0;
};

const fecha = (valor: Date): string => valor.toISOString().slice(0, 10);

@Injectable()
export class ServicioReportes {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheTablero,
  ) {}

  /** Los estudiantes de la asignación con su nota del trimestre, para quien dicta la materia o el administrador. */
  private async delReporte(asignacionId: string, trimestre: number, usuario: UsuarioToken) {
    const asignacion = await this.prisma.asignacion.findUnique({
      where: { id: asignacionId },
      select: { cursoId: true, docente: { select: { usuarioId: true } } },
    });
    const esSuya = usuario.roles.includes('DOCENTE') && asignacion?.docente.usuarioId === usuario.id;
    // El mismo 403 para una ajena y una inexistente: no se puede averiguar cuáles existen
    if (!asignacion || !(usuario.roles.includes('ADMIN') || esSuya)) {
      throw denegado();
    }
    const delTrimestre = { asignacionId, periodo: { numero: trimestre } };
    const matriculas = await this.prisma.matricula.findMany({
      where: { cursoId: asignacion.cursoId, OR: [{ estado: 'ACTIVA', estudiante: { activo: true } }, { calificaciones: { some: delTrimestre } }] },
      select: { estado: true, estudiante: { select: { activo: true } }, calificaciones: { where: delTrimestre } },
    });
    return matriculas.map(({ estado, estudiante, calificaciones: [nota] }) => ({ retirado: estado !== 'ACTIVA' || !estudiante.activo, nota }));
  }

  /** RF-23: cuántos estudiantes hay en cada estándar. */
  async estandares(asignacionId: string, trimestre: number, usuario: UsuarioToken): Promise<object> {
    const estudiantes = (await this.delReporte(asignacionId, trimestre, usuario)).filter((e) => !e.retirado);
    const distribucion = { DA: 0, AA: 0, PA: 0, NA: 0 };
    for (const { nota } of estudiantes) {
      const estandar = obtenerEstandarDesdeCualitativo(nota?.cualitativo?.trim() ?? null);
      if (estandar) {
        distribucion[estandar] += 1;
      }
    }
    return { asignacionId, trimestre, totalEstudiantes: estudiantes.length, distribucion };
  }

  /** RF-24: valoración de logros de la materia en el curso. */
  async valoracionLogros(asignacionId: string, trimestre: number, usuario: UsuarioToken): Promise<object> {
    const estudiantes = await this.delReporte(asignacionId, trimestre, usuario);
    const valoracion = calcularValoracionLogros(
      estudiantes.map(({ retirado, nota }) => ({
        retirado,
        notaFinal: nota?.notaFinal?.toNumber() ?? null,
        requiereRefuerzo: nota
          ? calcularCalificacionInmediata({
              aportesBloque1: nota.aportesBloque1.map((v) => v.toNumber()),
              aportesBloque2: nota.aportesBloque2.map((v) => v.toNumber()),
              refuerzo: nota.refuerzo?.toNumber() ?? null,
              notaProyecto: nota.notaProyecto?.toNumber() ?? 0,
              notaExamen: nota.notaExamen?.toNumber() ?? 0,
            }).requiereRefuerzo
          : false,
      })),
    );
    const { DOMINAN, ALCANZAN, INICIADO, NO_INICIADO } = valoracion.niveles;
    return {
      asignacionId,
      trimestre,
      niveles: valoracion.niveles,
      total: valoracion.total,
      promedioCurso: valoracion.promedio,
      conRefuerzo: valoracion.refuerzo,
      aprobados: DOMINAN.cantidad + ALCANZAN.cantidad,
      enRiesgo: INICIADO.cantidad + NO_INICIADO.cantidad,
      sinDatos: valoracion.sinDatos,
    };
  }

  /** RF-25: indicadores de todos los cursos, o de los de un año lectivo. */
  tableroInstitucional(anioLectivoId?: string): Promise<object> {
    return this.cache.obtener(`institucional:${anioLectivoId ?? 'todos'}`, () => this.calcularTablero(anioLectivoId));
  }

  private async calcularTablero(anioLectivoId?: string): Promise<object> {
    const curso = anioLectivoId ? { anioLectivoId } : {};
    const [cursos, estados, planificacionesPendientes] = await Promise.all([
      this.prisma.curso.findMany({
        where: curso,
        select: {
          id: true,
          nivel: true,
          paralelo: true,
          matriculas: {
            where: { estado: 'ACTIVA', estudiante: { activo: true } },
            select: { estudianteId: true, calificaciones: { where: { notaFinal: { not: null } }, select: { notaFinal: true } } },
          },
        },
        orderBy: [{ nivel: 'asc' }, { paralelo: 'asc' }],
      }),
      this.prisma.asistencia.groupBy({ by: ['estado'], where: { matricula: { curso } }, _count: true }),
      this.prisma.planificacion.count({ where: { estado: 'EN_REVISION', asignacion: { curso } } }),
    ]);
    const notasDe = (matriculas: (typeof cursos)[number]['matriculas']): number[] =>
      matriculas.flatMap((m) => m.calificaciones.map((c) => Number(c.notaFinal)));
    const matriculas = cursos.flatMap((c) => c.matriculas);
    return {
      totalEstudiantes: new Set(matriculas.map((m) => m.estudianteId)).size,
      promedioGeneral: promedio(notasDe(matriculas)),
      porcentajeAsistencia: asistencia(estados),
      planificacionesPendientes,
      cursos: cursos.map((c) => ({
        cursoId: c.id,
        nombre: `${c.nivel} ${c.paralelo}`,
        promedio: promedio(notasDe(c.matriculas)),
        enRiesgo: c.matriculas.filter((m) => m.calificaciones.some((n) => Number(n.notaFinal) < NOTA_MINIMA)).length,
      })),
    };
  }

  /** El estudiante del tablero: el propio, o el representado que indica el representante. */
  private async estudianteDelTablero(usuario: UsuarioToken, estudianteId: string | undefined) {
    const propias = await this.prisma.persona.findMany({ where: { usuarioId: usuario.id }, select: { id: true, tipo: true } });
    const idsDe = (tipo: 'ESTUDIANTE' | 'REPRESENTANTE'): string[] =>
      usuario.roles.includes(tipo) ? propias.filter((p) => p.tipo === tipo).map((p) => p.id) : [];
    const [propio] = idsDe('ESTUDIANTE');
    let elegido = propio && (!estudianteId || estudianteId === propio) ? propio : undefined;
    if (!elegido && usuario.roles.includes('REPRESENTANTE')) {
      if (!estudianteId) {
        throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'Indica el estudiante con estudianteId.');
      }
      const vinculos = await this.prisma.representacion.count({ where: { estudianteId, representanteId: { in: idsDe('REPRESENTANTE') } } });
      elegido = vinculos > 0 ? estudianteId : undefined;
    }
    // Un estudiante ajeno o inventado: el mismo 403
    if (!elegido) {
      throw denegado();
    }
    return this.prisma.persona.findUniqueOrThrow({ where: { id: elegido }, select: { id: true, nombres: true, apellidos: true } });
  }

  /** RF-28 y RF-38: notas, asistencia, horario, actividades y alertas del año lectivo en curso. */
  async miTablero(usuario: UsuarioToken, estudianteId?: string): Promise<object> {
    const estudiante = await this.estudianteDelTablero(usuario, estudianteId);
    const todas = await this.prisma.matricula.findMany({
      where: { estudianteId: estudiante.id, estado: 'ACTIVA' },
      select: { id: true, cursoId: true, curso: { select: { anioLectivoId: true, anioLectivo: { select: { activo: true } } } } },
      orderBy: [{ curso: { anioLectivo: { fechaInicio: 'desc' } } }],
    });
    const anio = (todas.find((m) => m.curso.anioLectivo.activo) ?? todas[0])?.curso.anioLectivoId;
    const matriculas = todas.filter((m) => m.curso.anioLectivoId === anio);
    const ids = matriculas.map((m) => m.id);
    const cursos = matriculas.map((m) => m.cursoId);

    const [notas, estados, asignaciones, tareas] = await Promise.all([
      this.prisma.calificacion.findMany({
        where: { matriculaId: { in: ids } },
        include: { ...conPeriodo, asignacion: { select: { materia: { select: { nombre: true } } } } },
        orderBy: [{ periodo: { numero: 'asc' } }, { asignacion: { materia: { nombre: 'asc' } } }],
      }),
      this.prisma.asistencia.groupBy({ by: ['estado'], where: { matriculaId: { in: ids } }, _count: true }),
      this.prisma.asignacion.findMany({
        where: { cursoId: { in: cursos } },
        select: { horarios: true, materia: { select: { nombre: true } }, docente: { select: { nombres: true, apellidos: true } } },
      }),
      this.prisma.tarea.findMany({
        where: { asignacion: { cursoId: { in: cursos } }, fechaEntrega: { gte: new Date(fecha(new Date())) } },
        select: { id: true, titulo: true, tipo: true, fechaEntrega: true, asignacion: { select: { materia: { select: { nombre: true } } } } },
        orderBy: { fechaEntrega: 'asc' },
        take: 20,
      }),
    ]);
    const calificaciones = notas.map((fila) => ({ ...aRespuesta(fila), materia: fila.asignacion.materia.nombre }));
    const horario = asignaciones
      .flatMap((a) =>
        (Array.isArray(a.horarios) ? (a.horarios as unknown as { dia: number; hora: string; aula?: string }[]) : []).map((bloque) => ({
          ...bloque,
          materia: a.materia.nombre,
          docente: `${a.docente.nombres} ${a.docente.apellidos}`,
        })),
      )
      .sort((a, b) => a.dia - b.dia || a.hora.localeCompare(b.hora));
    const finales = calificaciones.filter((c): c is typeof c & { notaFinal: number } => c.notaFinal !== null);
    return {
      estudianteId: estudiante.id,
      nombreEstudiante: `${estudiante.nombres} ${estudiante.apellidos}`,
      promedioGeneral: promedio(finales.map((c) => c.notaFinal)),
      porcentajeAsistencia: asistencia(estados),
      alertasPromedioBajo: finales.filter((c) => c.notaFinal < NOTA_MINIMA).map((c) => ({ materia: c.materia, notaFinal: c.notaFinal })),
      calificaciones,
      horario,
      actividadesProximas: tareas.map((t) => ({
        id: t.id,
        titulo: t.titulo,
        tipo: t.tipo,
        materia: t.asignacion.materia.nombre,
        fechaEntrega: fecha(t.fechaEntrega),
      })),
    };
  }
}
