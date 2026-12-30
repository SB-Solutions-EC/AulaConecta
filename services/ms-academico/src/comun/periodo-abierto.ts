import { Prisma } from '../generado/prisma/client';
import { ExcepcionApi } from './excepcion-api';

/**
 * Vuelve a comprobar el trimestre dentro de la transacción que escribe y lo deja bloqueado hasta el commit:
 * un cierre simultáneo espera, así que nada se guarda en un trimestre ya cerrado (RN-18).
 */
export async function exigirPeriodoAbierto(tx: Prisma.TransactionClient, periodoId: string, mensaje: string): Promise<void> {
  const filas = await tx.$queryRaw<{ cerrado: boolean }[]>`SELECT cerrado FROM periodo WHERE id = ${periodoId}::uuid FOR SHARE`;
  if (filas[0]?.cerrado !== false) {
    throw new ExcepcionApi(409, 'TRIMESTRE_CERRADO', mensaje);
  }
}
