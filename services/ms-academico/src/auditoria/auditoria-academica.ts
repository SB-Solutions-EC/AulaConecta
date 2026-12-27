import { randomUUID } from 'node:crypto';
import { Prisma } from '../generado/prisma/client';

// Historial de cambios académicos (RNF-09). Cada cambio de una nota o de un trimestre deja una fila en `auditoria`,
// en la misma transacción que el cambio. La tabla solo admite inserciones (trigger de la migración 20261215).

export type EntidadAuditable = 'CALIFICACION' | 'PERIODO';
export type AccionAuditoria = 'CREATE' | 'UPDATE';

/** Campos de una nota que quedan en el historial: lo que el docente o el recálculo pueden cambiar. */
export function instantaneaNota(fila: {
  aportesBloque1: Prisma.Decimal[];
  aportesBloque2: Prisma.Decimal[];
  refuerzo: Prisma.Decimal | null;
  notaProyecto: Prisma.Decimal | null;
  notaExamen: Prisma.Decimal | null;
  notaFinal: Prisma.Decimal | null;
  cualitativo: string | null;
}): Record<string, unknown> {
  const numero = (valor: Prisma.Decimal | null): number | null => (valor === null ? null : valor.toNumber());
  return {
    aportesBloque1: fila.aportesBloque1.map((n) => n.toNumber()),
    aportesBloque2: fila.aportesBloque2.map((n) => n.toNumber()),
    refuerzo: numero(fila.refuerzo),
    notaProyecto: numero(fila.notaProyecto),
    notaExamen: numero(fila.notaExamen),
    notaFinal: numero(fila.notaFinal),
    cualitativo: fila.cualitativo,
  };
}

/** Inserta el registro si algo cambió (un guardado sin cambios no ensucia el historial). */
export async function registrarCambioAcademico(
  tx: Prisma.TransactionClient,
  entidad: EntidadAuditable,
  registroId: string,
  accion: AccionAuditoria,
  anterior: Record<string, unknown> | null,
  nuevo: Record<string, unknown>,
  usuarioId: string,
): Promise<void> {
  if (anterior !== null && JSON.stringify(anterior) === JSON.stringify(nuevo)) {
    return;
  }
  await tx.auditoria.create({
    data: {
      id: randomUUID(),
      usuarioId,
      entidad,
      registroId,
      accion,
      valorAnterior: anterior === null ? Prisma.DbNull : (anterior as Prisma.InputJsonValue),
      valorNuevo: nuevo as Prisma.InputJsonValue,
    },
  });
}
