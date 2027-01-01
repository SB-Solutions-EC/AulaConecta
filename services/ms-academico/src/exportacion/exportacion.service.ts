import { Injectable } from '@nestjs/common';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { crearLibroSeguro, nombreArchivoSeguro } from './libro-seguro';

// Libro de notas finales de una asignación y un trimestre (RF-26, T1203-M), sin cédulas (I-06) y sin fórmulas
// (T-04). Las columnas pueden cambiar cuando el colegio entregue el formato de carga del sistema oficial.

@Injectable()
export class ServicioExportacion {
  constructor(private readonly prisma: PrismaService) {}

  async notas(asignacionId: string, trimestre: number, usuario: UsuarioToken): Promise<{ nombreArchivo: string; libro: Buffer }> {
    const asignacion = await this.prisma.asignacion.findUnique({
      where: { id: asignacionId },
      include: { docente: { select: { usuarioId: true } }, curso: true, materia: { select: { codigo: true } } },
    });
    const esSuya = usuario.roles.includes('DOCENTE') && asignacion?.docente.usuarioId === usuario.id;
    // El mismo 403 para una ajena y una inexistente: no se puede averiguar cuáles existen
    if (!asignacion || !(usuario.roles.includes('ADMIN') || esSuya)) {
      throw new ExcepcionApi(403, 'ACCESO_DENEGADO', 'No tienes permiso para exportar estas calificaciones.');
    }
    const periodo = await this.prisma.periodo.findUnique({
      where: { anioLectivoId_numero: { anioLectivoId: asignacion.curso.anioLectivoId, numero: trimestre } },
    });
    if (!periodo) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El trimestre no está configurado en el año lectivo.');
    }
    // Los matriculados de hoy y quien ya tenga nota aunque se haya retirado: una nota puesta no desaparece
    const matriculas = await this.prisma.matricula.findMany({
      where: {
        cursoId: asignacion.cursoId,
        OR: [{ estado: 'ACTIVA', estudiante: { activo: true } }, { calificaciones: { some: { asignacionId, periodoId: periodo.id } } }],
      },
      select: {
        estudiante: { select: { nombres: true, apellidos: true } },
        calificaciones: { where: { asignacionId, periodoId: periodo.id }, select: { notaFinal: true, cualitativo: true } },
      },
      orderBy: [{ estudiante: { apellidos: 'asc' } }, { estudiante: { nombres: 'asc' } }],
    });
    const filas = matriculas.map(({ estudiante, calificaciones: [nota] }, i) => {
      const final = nota?.notaFinal?.toNumber() ?? null;
      return [i + 1, `${estudiante.apellidos} ${estudiante.nombres}`, final, final === null ? null : (nota.cualitativo?.trim() ?? null), final === null ? 'INCOMPLETA' : null];
    });
    const { curso, materia } = asignacion;
    return {
      nombreArchivo: nombreArchivoSeguro(`notas-${curso.nivel}-${curso.paralelo}-${materia.codigo}-T${trimestre}`),
      libro: crearLibroSeguro(`Notas T${trimestre}`, [['N.º', 'Estudiante', 'Nota final', 'Cualitativo', 'Observación'], ...filas]),
    };
  }
}
