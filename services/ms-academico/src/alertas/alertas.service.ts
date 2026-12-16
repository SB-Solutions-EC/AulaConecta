import { Injectable } from '@nestjs/common';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { Prisma } from '../generado/prisma/client';
import { circuloDe } from '../personas/circulo';

// Alertas académicas para la pantalla de inicio (RF-28, RF-30): materias con nota final menor a 7.
// Cada quien ve solo las que le corresponden, con la misma regla que GET /calificaciones: el docente,
// las de sus materias; el estudiante, las suyas; el representante, las de sus representados; el
// administrador, todas. Los nombres llegan resueltos para que la PWA no necesite permisos extra.

/** Nota mínima para aprobar; por debajo, alerta de promedio bajo. */
export const NOTA_MINIMA = 7;
const LIMITE = 200;

export interface AlertaAcademica {
  calificacionId: string;
  estudiante: { id: string; nombres: string; apellidos: string };
  materia: { id: string; nombre: string };
  curso: { id: string; nivel: string; paralelo: string };
  trimestre: number;
  notaFinal: number;
  cualitativo: string | null;
}

@Injectable()
export class ServicioAlertas {
  constructor(private readonly prisma: PrismaService) {}

  async listar(usuario: UsuarioToken): Promise<AlertaAcademica[]> {
    const condiciones: Prisma.CalificacionWhereInput[] = [
      { notaFinal: { lt: NOTA_MINIMA } },
      { matricula: { estado: 'ACTIVA', estudiante: { activo: true } } },
    ];
    if (!usuario.roles.includes('ADMIN')) {
      const permitidas: Prisma.CalificacionWhereInput[] = [];
      if (usuario.roles.includes('DOCENTE')) {
        permitidas.push({ asignacion: { docente: { usuarioId: usuario.id } } });
      }
      if (usuario.roles.includes('ESTUDIANTE') || usuario.roles.includes('REPRESENTANTE')) {
        const circulo = await circuloDe(this.prisma, usuario);
        if (circulo && circulo.estudiantes.length > 0) {
          permitidas.push({ matricula: { estudianteId: { in: circulo.estudiantes } } });
        }
      }
      if (permitidas.length === 0) {
        return [];
      }
      condiciones.push({ OR: permitidas });
    }

    const filas = await this.prisma.calificacion.findMany({
      where: { AND: condiciones },
      select: {
        id: true,
        notaFinal: true,
        cualitativo: true,
        periodo: { select: { numero: true } },
        asignacion: { select: { materia: { select: { id: true, nombre: true } } } },
        matricula: {
          select: {
            curso: { select: { id: true, nivel: true, paralelo: true } },
            estudiante: { select: { id: true, nombres: true, apellidos: true } },
          },
        },
      },
      orderBy: [{ notaFinal: 'asc' }, { id: 'asc' }],
      take: LIMITE,
    });

    return filas.map((fila) => ({
      calificacionId: fila.id,
      estudiante: fila.matricula.estudiante,
      materia: fila.asignacion.materia,
      curso: fila.matricula.curso,
      trimestre: fila.periodo.numero,
      notaFinal: fila.notaFinal?.toNumber() ?? 0,
      cualitativo: fila.cualitativo,
    }));
  }
}
