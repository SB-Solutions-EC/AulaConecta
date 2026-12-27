import { Injectable } from '@nestjs/common';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { type Auditoria } from '../generado/prisma/client';

// Consulta del historial (RNF-09). Reglas:
//  - historial de una nota: el administrador, y el docente de esa materia y curso; los demás reciben 403;
//  - listado de todas las notas: solo el administrador;
//  - cambios de trimestre (cierre): solo el administrador.

export interface RegistroAuditoriaAcademica {
  id: string;
  entidad: string;
  entidadId: string;
  accion: string;
  valorAnterior: Record<string, unknown> | null;
  valorNuevo: Record<string, unknown> | null;
  usuarioId: string;
  ocurridoEn: string;
}

const aRespuesta = (fila: Auditoria): RegistroAuditoriaAcademica => ({
  id: fila.id,
  entidad: fila.entidad,
  entidadId: fila.registroId ?? '',
  accion: fila.accion,
  valorAnterior: (fila.valorAnterior as Record<string, unknown> | null) ?? null,
  valorNuevo: (fila.valorNuevo as Record<string, unknown> | null) ?? null,
  usuarioId: fila.usuarioId ?? '',
  ocurridoEn: fila.ocurridoEn.toISOString(),
});

const prohibido = (mensaje: string): ExcepcionApi => new ExcepcionApi(403, 'ACCESO_DENEGADO', mensaje);

@Injectable()
export class ServicioAuditoriaAcademica {
  constructor(private readonly prisma: PrismaService) {}

  async historialCalificacion(calificacionId: string | undefined, usuario: UsuarioToken): Promise<RegistroAuditoriaAcademica[]> {
    const esAdmin = usuario.roles.includes('ADMIN');
    if (!calificacionId) {
      if (!esAdmin) {
        throw prohibido('Solo el administrador puede ver el historial de todas las notas.');
      }
      const filas = await this.prisma.auditoria.findMany({ where: { entidad: 'CALIFICACION' }, orderBy: { ocurridoEn: 'asc' }, take: 1000 });
      return filas.map(aRespuesta);
    }
    if (!esAdmin) {
      const calificacion = await this.prisma.calificacion.findUnique({
        where: { id: calificacionId },
        select: { asignacion: { select: { docente: { select: { usuarioId: true } } } } },
      });
      if (!calificacion || calificacion.asignacion.docente.usuarioId !== usuario.id) {
        throw prohibido('Solo el docente de la materia puede ver el historial de esta nota.');
      }
    }
    const filas = await this.prisma.auditoria.findMany({
      where: { entidad: 'CALIFICACION', registroId: calificacionId },
      orderBy: { ocurridoEn: 'asc' },
    });
    return filas.map(aRespuesta);
  }

  async historialPeriodo(periodoId: string, usuario: UsuarioToken): Promise<RegistroAuditoriaAcademica[]> {
    if (!usuario.roles.includes('ADMIN')) {
      throw prohibido('Solo el administrador puede ver el historial de los trimestres.');
    }
    const filas = await this.prisma.auditoria.findMany({ where: { entidad: 'PERIODO', registroId: periodoId }, orderBy: { ocurridoEn: 'asc' } });
    return filas.map(aRespuesta);
  }
}
