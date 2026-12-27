import { Injectable } from '@nestjs/common';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { calcularCalificacionInmediata, PONDERACIONES_OFICIALES, validarPonderaciones, type PonderacionesCalificacion } from '../generado/calculo-notas';
import { Prisma } from '../generado/prisma/client';
import { instantaneaNota, registrarCambioAcademico } from '../auditoria/auditoria-academica';
import { SolicitudParametro } from './solicitudes.dto';

// Parámetros del colegio (RNF-10). Al cambiar las ponderaciones se recalculan las notas de los trimestres ABIERTOS
// con packages/calculo-notas; los aportes guardados no cambian y los trimestres cerrados conservan sus notas (RN-18).

export const CLAVE_PONDERACIONES = 'ponderaciones_calificaciones';
const MINIMO_APROBACION_OFICIAL = 7;

export interface Parametro {
  id: string;
  clave: string;
  valor: Record<string, unknown>;
  version: number;
}

const aRespuesta = (fila: { id: string; clave: string; valor: Prisma.JsonValue; version: number }): Parametro => ({
  id: fila.id,
  clave: fila.clave,
  valor: fila.valor as Record<string, unknown>,
  version: fila.version,
});

@Injectable()
export class ServicioParametros {
  constructor(private readonly prisma: PrismaService) {}

  async listar(): Promise<Parametro[]> {
    const filas = await this.prisma.parametro.findMany({ orderBy: { clave: 'asc' } });
    return filas.map(aRespuesta);
  }

  /** Ponderaciones vigentes; si no hay fila, las oficiales (la migración siembra la fila). */
  async ponderaciones(): Promise<PonderacionesCalificacion> {
    const fila = await this.prisma.parametro.findUnique({ where: { clave: CLAVE_PONDERACIONES } });
    if (!fila) {
      return { ...PONDERACIONES_OFICIALES };
    }
    const { aportes, proyecto, examen } = fila.valor as Record<string, number>;
    return { aportes, proyecto, examen };
  }

  async actualizar(solicitud: SolicitudParametro, usuario: UsuarioToken): Promise<Parametro> {
    const actual = await this.prisma.parametro.findUnique({ where: { clave: solicitud.clave } });
    if (!actual) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El parámetro no existe.');
    }

    let valor: Record<string, unknown> = { ...(actual.valor as Record<string, unknown>), ...solicitud.valor };
    if (solicitud.clave === CLAVE_PONDERACIONES) {
      const errores = validarPonderaciones(solicitud.valor);
      const minimo = solicitud.valor.minimoAprobacion;
      if (minimo !== undefined && (typeof minimo !== 'number' || !Number.isFinite(minimo) || minimo < 1 || minimo > 10)) {
        errores.push('minimoAprobacion debe ser una nota de 1 a 10');
      }
      if (errores.length > 0) {
        throw new ExcepcionApi(400, 'DATOS_INVALIDOS', errores.join('; '));
      }
      valor = { aportes: solicitud.valor.aportes, proyecto: solicitud.valor.proyecto, examen: solicitud.valor.examen, minimoAprobacion: minimo ?? MINIMO_APROBACION_OFICIAL };
    }
    if (solicitud.version !== actual.version) {
      throw new ExcepcionApi(409, 'CONFLICTO_VERSION', 'El parámetro cambió mientras lo editabas.');
    }

    const cambiaPonderaciones = solicitud.clave === CLAVE_PONDERACIONES;
    return this.prisma.$transaction(async (tx) => {
      // Bloqueo optimista: si otro administrador cambió antes, no se pisa
      const { count } = await tx.parametro.updateMany({
        where: { id: actual.id, version: actual.version },
        data: { valor: valor as Prisma.InputJsonValue, version: { increment: 1 }, actualizadoPor: usuario.id },
      });
      if (count === 0) {
        throw new ExcepcionApi(409, 'CONFLICTO_VERSION', 'El parámetro cambió mientras lo editabas.');
      }
      if (cambiaPonderaciones) {
        await this.recalcularAbiertos(tx, { aportes: valor.aportes as number, proyecto: valor.proyecto as number, examen: valor.examen as number }, usuario.id);
      }
      return aRespuesta(await tx.parametro.findUniqueOrThrow({ where: { id: actual.id } }));
    });
  }

  /** Vuelve a calcular la nota final y el cualitativo de las calificaciones de trimestres abiertos. */
  private async recalcularAbiertos(tx: Prisma.TransactionClient, ponderaciones: PonderacionesCalificacion, usuarioId: string): Promise<void> {
    const filas = await tx.calificacion.findMany({
      where: { periodo: { cerrado: false } },
      select: { id: true, aportesBloque1: true, aportesBloque2: true, refuerzo: true, notaProyecto: true, notaExamen: true, notaFinal: true, cualitativo: true },
    });
    const aNumero = (valor: Prisma.Decimal | null): number | undefined => (valor === null ? undefined : valor.toNumber());
    for (const fila of filas) {
      const resultado = calcularCalificacionInmediata(
        {
          aportesBloque1: fila.aportesBloque1.map((n) => n.toNumber()),
          aportesBloque2: fila.aportesBloque2.map((n) => n.toNumber()),
          refuerzo: aNumero(fila.refuerzo),
          notaProyecto: aNumero(fila.notaProyecto),
          notaExamen: aNumero(fila.notaExamen),
        },
        ponderaciones,
      );
      await tx.calificacion.update({ where: { id: fila.id }, data: { notaFinal: resultado.notaFinal, cualitativo: resultado.cualitativo } });
      await registrarCambioAcademico(tx, 'CALIFICACION', fila.id, 'UPDATE', instantaneaNota(fila), { ...instantaneaNota(fila), notaFinal: resultado.notaFinal, cualitativo: resultado.cualitativo }, usuarioId);
    }
  }
}
