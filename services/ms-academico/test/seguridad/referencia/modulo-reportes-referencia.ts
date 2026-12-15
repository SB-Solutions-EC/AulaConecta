import { Controller, Get, Module, Query } from '@nestjs/common';
import { Matches } from 'class-validator';
import { calcularCalificacionInmediata, calcularValoracionLogros, obtenerEstandarDesdeCualitativo } from '../../../../../packages/calculo-notas/src/index';
import { Roles, UsuarioActual } from '../../../src/autenticacion/guardia-jwt';
import { UsuarioToken } from '../../../src/autenticacion/verificador-jwt';
import { ExcepcionApi } from '../../../src/comun/excepcion-api';
import { Identificador, Opcional } from '../../../src/comun/validadores';
import { AlmacenCalificacionesReferencia, Calificacion, ModuloCalificacionesReferencia } from './modulo-calificaciones-referencia';
import { AlmacenReferencia, ModuloMatriculaReferencia } from './modulo-matricula-referencia';

// Implementación de referencia de los reportes (RF-23, RF-24, RF-25, RF-28) que cumple la suite de acceso a
// reportes por rol (T1130-A). Calcula en memoria y no forma parte del servicio; muestra quién ve cada reporte,
// según la matriz de permisos del documento integrado:
//  - hoja de estándares y valoración de logros de una asignación: el administrador y el docente de esa asignación
//    (403 idéntico para una ajena y una inventada); nadie más, tampoco la secretaría (RN-17);
//  - tablero institucional: solo el administrador (RF-25, CU-08);
//  - mi tablero: el estudiante, el suyo; el representante, el de un representado que indica con `estudianteId`.

const denegado = (): ExcepcionApi => new ExcepcionApi(403, 'ACCESO_DENEGADO', 'No tienes permiso para esta acción.');

class FiltroReporte {
  @Identificador() asignacionId: string;
  // Llega como texto en la consulta: sin conversión implícita
  @Matches(/^[1-3]$/, { message: 'trimestre va de 1 a 3' }) trimestre: string;
}

class FiltroTableroInstitucional {
  @Opcional() @Identificador() anioLectivoId?: string;
}

class FiltroMiTablero {
  @Opcional() @Identificador() estudianteId?: string;
}

@Controller('reportes')
class ControladorReportesReferencia {
  constructor(
    private readonly almacen: AlmacenReferencia,
    private readonly notas: AlmacenCalificacionesReferencia,
  ) {}

  /** Calificaciones de la asignación y el trimestre, si quien pide es el administrador o el docente de la asignación. */
  private delReporte(usuario: UsuarioToken, { asignacionId, trimestre }: FiltroReporte): Calificacion[] {
    const asignacion = this.almacen.asignaciones.get(asignacionId);
    const propios = usuario.roles.includes('DOCENTE') ? new Set(this.almacen.personasDe(usuario.id, 'DOCENTE').map((p) => p.id)) : new Set<string>();
    // Asignación ajena o inexistente: el mismo 403
    if (!asignacion || !(usuario.roles.includes('ADMIN') || propios.has(asignacion.docenteId))) {
      throw denegado();
    }
    return this.notas.vigentes().filter((c) => c.asignacionId === asignacionId && c.trimestre === Number(trimestre));
  }

  private matriculadosDe(asignacionId: string): number {
    const cursoId = this.almacen.asignaciones.get(asignacionId)?.cursoId;
    return this.almacen.matriculas.filter((m) => m.cursoId === cursoId).length;
  }

  /** RF-23: cuántos estudiantes hay en cada estándar. */
  @Get('estandares')
  @Roles('ADMIN', 'DOCENTE')
  estandares(@UsuarioActual() usuario: UsuarioToken, @Query() filtro: FiltroReporte): object {
    const notas = this.delReporte(usuario, filtro);
    const distribucion = { DA: 0, AA: 0, PA: 0, NA: 0 };
    for (const nota of notas) {
      const estandar = obtenerEstandarDesdeCualitativo(nota.cualitativo);
      if (estandar) {
        distribucion[estandar] += 1;
      }
    }
    return { asignacionId: filtro.asignacionId, trimestre: Number(filtro.trimestre), totalEstudiantes: this.matriculadosDe(filtro.asignacionId), distribucion };
  }

  /**
   * RF-24 (T1201-A): el reporte de valoración de logros de la materia en el curso, con el mismo cálculo del paquete
   * compartido: cada matriculado del curso cuenta una vez, y el que no tiene nota cae en «retirados o sin nota».
   */
  @Get('valoracion-logros')
  @Roles('ADMIN', 'DOCENTE')
  valoracionLogros(@UsuarioActual() usuario: UsuarioToken, @Query() filtro: FiltroReporte): object {
    const notas = new Map(this.delReporte(usuario, filtro).map((c) => [c.matriculaId, c]));
    const cursoId = this.almacen.asignaciones.get(filtro.asignacionId)?.cursoId;
    const estudiantes = this.almacen.matriculas
      .filter((m) => m.cursoId === cursoId)
      .map((m) => {
        const nota = notas.get(m.id);
        return { notaFinal: nota?.notaFinal ?? null, requiereRefuerzo: nota ? calcularCalificacionInmediata(nota).requiereRefuerzo : false };
      });
    const valoracion = calcularValoracionLogros(estudiantes);
    const { DOMINAN, ALCANZAN, INICIADO, NO_INICIADO } = valoracion.niveles;
    return {
      asignacionId: filtro.asignacionId,
      trimestre: Number(filtro.trimestre),
      niveles: valoracion.niveles,
      total: valoracion.total,
      promedioCurso: valoracion.promedio,
      conRefuerzo: valoracion.refuerzo,
      aprobados: DOMINAN.cantidad + ALCANZAN.cantidad,
      enRiesgo: INICIADO.cantidad + NO_INICIADO.cantidad,
      sinDatos: valoracion.sinDatos,
    };
  }

  /** RF-25: el tablero de todos los cursos es solo del administrador. */
  @Get('tablero-institucional')
  @Roles('ADMIN')
  tableroInstitucional(@Query() _filtro: FiltroTableroInstitucional): object {
    const notas = this.notas.vigentes();
    const cursos = [...new Set(this.almacen.matriculas.map((m) => m.cursoId))].map((cursoId) => {
      const delCurso = notas.filter((c) => this.almacen.asignaciones.get(c.asignacionId)?.cursoId === cursoId);
      const promedio = delCurso.length ? delCurso.reduce((t, c) => t + c.notaFinal, 0) / delCurso.length : 0;
      return { cursoId, nombre: cursoId, promedio: Math.trunc(promedio * 100 + 1e-9) / 100, enRiesgo: delCurso.filter((c) => c.notaFinal < 7).length };
    });
    const promedioGeneral = notas.length ? notas.reduce((t, c) => t + c.notaFinal, 0) / notas.length : 0;
    return {
      totalEstudiantes: this.almacen.matriculas.length,
      promedioGeneral: Math.trunc(promedioGeneral * 100 + 1e-9) / 100,
      porcentajeAsistencia: 0,
      planificacionesPendientes: 0,
      cursos,
    };
  }

  /** RF-28, RF-38: el tablero del estudiante autenticado, o del representado que indica el representante. */
  @Get('mi-tablero')
  @Roles('ESTUDIANTE', 'REPRESENTANTE')
  miTablero(@UsuarioActual() usuario: UsuarioToken, @Query() { estudianteId }: FiltroMiTablero): object {
    let estudiante: string | undefined;
    if (usuario.roles.includes('ESTUDIANTE')) {
      estudiante = this.almacen.personasDe(usuario.id, 'ESTUDIANTE')[0]?.id;
      // Pedir el tablero de otro estudiante responde 403
      if (!estudiante || (estudianteId && estudianteId !== estudiante)) {
        throw denegado();
      }
    } else {
      if (!estudianteId) {
        throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'Indica el estudiante con estudianteId.');
      }
      const propios = new Set(this.almacen.personasDe(usuario.id, 'REPRESENTANTE').map((p) => p.id));
      const representa = this.almacen.representaciones.some((r) => propios.has(r.representanteId) && r.estudianteId === estudianteId);
      // Un estudiante ajeno o inventado: el mismo 403
      if (!representa) {
        throw denegado();
      }
      estudiante = estudianteId;
    }
    const matriculas = new Set(this.almacen.matriculas.filter((m) => m.estudianteId === estudiante).map((m) => m.id));
    const calificaciones = this.notas.vigentes().filter((c) => matriculas.has(c.matriculaId));
    const promedio = calificaciones.length ? calificaciones.reduce((t, c) => t + c.notaFinal, 0) / calificaciones.length : 0;
    return {
      estudianteId: estudiante,
      promedioGeneral: Math.trunc(promedio * 100 + 1e-9) / 100,
      porcentajeAsistencia: 0,
      alertasPromedioBajo: calificaciones
        .filter((c) => c.notaFinal < 7)
        .map((c) => ({ materia: this.almacen.asignaciones.get(c.asignacionId)?.materiaId ?? '', notaFinal: c.notaFinal })),
      calificaciones,
      horario: [],
    };
  }
}

@Module({
  imports: [ModuloMatriculaReferencia, ModuloCalificacionesReferencia],
  controllers: [ControladorReportesReferencia],
})
export class ModuloReportesReferencia {}
