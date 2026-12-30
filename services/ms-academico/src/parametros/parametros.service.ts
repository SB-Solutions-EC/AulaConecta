import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { calcularCalificacionInmediata, PONDERACIONES_OFICIALES, validarPonderaciones, type PonderacionesCalificacion } from '../generado/calculo-notas';
import { Prisma } from '../generado/prisma/client';
import { instantaneaNota, registrarCambioAcademico } from '../auditoria/auditoria-academica';
import { emitirPromedioBajoSiCruza } from '../outbox/eventos';
import { SolicitudParametro } from './solicitudes.dto';

// Parámetros del colegio (RNF-10). Al cambiar las ponderaciones se recalculan las notas de los trimestres ABIERTOS
// con packages/calculo-notas; los aportes guardados no cambian y los trimestres cerrados conservan sus notas (RN-18).

export const CLAVE_PONDERACIONES = 'ponderaciones_calificaciones';
const MINIMO_APROBACION_OFICIAL = 7;
/** Filas que se leen por página al recalcular; cada fila se actualiza en su propia transacción corta. */
const TAMANO_PAGINA_RECALCULO = 100;
const INTENTOS_POR_FILA = 3;

const seleccionRecalculo = {
  id: true,
  version: true,
  matriculaId: true,
  asignacionId: true,
  periodo: { select: { numero: true } },
  aportesBloque1: true,
  aportesBloque2: true,
  refuerzo: true,
  notaProyecto: true,
  notaExamen: true,
  notaFinal: true,
  cualitativo: true,
  matricula: { select: { estado: true, estudiante: { select: { activo: true } } } },
} as const;
type FilaRecalculo = Prisma.CalificacionGetPayload<{ select: typeof seleccionRecalculo }>;

interface CambioPonderaciones {
  ponderaciones: PonderacionesCalificacion;
  version: number;
  usuarioId: string;
}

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
export class ServicioParametros implements OnApplicationBootstrap {
  private readonly registro = new Logger('Parametros');

  constructor(private readonly prisma: PrismaService) {}

  /** En segundo plano: el arranque no espera a que se recorran las notas. */
  onApplicationBootstrap(): void {
    void this.retomarRecalculo();
  }

  /**
   * Termina un recálculo que un reinicio dejó a medias. Solo escribe las notas que no coinciden con las
   * ponderaciones vigentes; si nadie las cambió nunca, no hay nada que retomar. Nunca lanza.
   */
  async retomarRecalculo(): Promise<void> {
    try {
      const fila = await this.prisma.parametro.findUnique({ where: { clave: CLAVE_PONDERACIONES } });
      if (!fila?.actualizadoPor) {
        return;
      }
      const { aportes, proyecto, examen } = fila.valor as Record<string, number>;
      await this.recalcularAbiertos({ ponderaciones: { aportes, proyecto, examen }, version: fila.version, usuarioId: fila.actualizadoPor });
    } catch {
      this.registro.warn('No se pudo retomar el recálculo de notas al arrancar.');
    }
  }

  async listar(): Promise<Parametro[]> {
    const filas = await this.prisma.parametro.findMany({ orderBy: { clave: 'asc' } });
    return filas.map(aRespuesta);
  }

  /** Ponderaciones vigentes; si no hay fila, las oficiales (la migración siembra la fila). */
  async ponderaciones(): Promise<PonderacionesCalificacion> {
    return this.leerPonderaciones(this.prisma);
  }

  /**
   * Las mismas, bloqueadas hasta el commit de `tx`: un cambio de ponderaciones espera a que termine, así que la
   * nota que se está guardando no queda calculada con pesos viejos después del recálculo.
   */
  async ponderacionesBloqueadas(tx: Prisma.TransactionClient): Promise<PonderacionesCalificacion> {
    await tx.$queryRaw`SELECT id FROM parametro WHERE clave = ${CLAVE_PONDERACIONES} FOR SHARE`;
    return this.leerPonderaciones(tx);
  }

  private async leerPonderaciones(cliente: Prisma.TransactionClient): Promise<PonderacionesCalificacion> {
    const fila = await cliente.parametro.findUnique({ where: { clave: CLAVE_PONDERACIONES } });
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
    const guardado = await this.prisma.$transaction(async (tx) => {
      // Bloqueo optimista: si otro administrador cambió antes, no se pisa
      const { count } = await tx.parametro.updateMany({
        where: { id: actual.id, version: actual.version },
        data: { valor: valor as Prisma.InputJsonValue, version: { increment: 1 }, actualizadoPor: usuario.id },
      });
      if (count === 0) {
        throw new ExcepcionApi(409, 'CONFLICTO_VERSION', 'El parámetro cambió mientras lo editabas.');
      }
      return aRespuesta(await tx.parametro.findUniqueOrThrow({ where: { id: actual.id } }));
    });
    if (cambiaPonderaciones) {
      // Después del commit y en transacciones cortas por nota: la vigencia de las ponderaciones no espera al recálculo
      const cambio = {
        ponderaciones: { aportes: valor.aportes as number, proyecto: valor.proyecto as number, examen: valor.examen as number },
        version: guardado.version,
        usuarioId: usuario.id,
      };
      await this.recalcularAbiertos(cambio);
    }
    return guardado;
  }

  /**
   * Vuelve a calcular la nota final y el cualitativo de las calificaciones de trimestres abiertos (RNF-10).
   * Lee por páginas (cursor de id) y actualiza cada página en una transacción corta (100 notas) con bloqueo
   * optimista, para no pisar lo que un docente guarde a la vez. Una nota que baja de 7 deja el aviso al
   * representante en la misma transacción. Sin llamadas de red: el publicador envía después.
   * Si las ponderaciones vuelven a cambiar, se detiene: el recálculo del cambio nuevo recorre todas las notas.
   */
  private async recalcularAbiertos(cambio: CambioPonderaciones): Promise<void> {
    let cursor: string | undefined;
    for (;;) {
      const pagina = await this.prisma.calificacion.findMany({
        where: { periodo: { cerrado: false } },
        select: seleccionRecalculo,
        orderBy: { id: 'asc' },
        take: TAMANO_PAGINA_RECALCULO,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (!(await this.recalcularPagina(pagina, cambio)) || pagina.length < TAMANO_PAGINA_RECALCULO) {
        return;
      }
      cursor = pagina[pagina.length - 1].id;
    }
  }

  /**
   * Primer paso de cada transacción del recálculo: bloquea las ponderaciones y los trimestres abiertos (en ese
   * orden, como al guardar una nota) y devuelve false si ya hay ponderaciones más nuevas.
   */
  private async sigueVigente(tx: Prisma.TransactionClient, version: number): Promise<boolean> {
    const filas = await tx.$queryRaw<{ version: number }[]>`SELECT version FROM parametro WHERE clave = ${CLAVE_PONDERACIONES} FOR SHARE`;
    await tx.$queryRaw`SELECT id FROM periodo WHERE cerrado = false ORDER BY id FOR SHARE`;
    return filas[0]?.version === version;
  }

  /** Nunca lanza. False si el recálculo quedó obsoleto. Las notas que cambiaron a la vez se reintentan una a una; si falla la página, se rehace nota por nota. */
  private async recalcularPagina(pagina: FilaRecalculo[], cambio: CambioPonderaciones): Promise<boolean> {
    let conflictos: FilaRecalculo[];
    try {
      const resultado = await this.prisma.$transaction(async (tx) => {
        if (!(await this.sigueVigente(tx, cambio.version))) {
          return null;
        }
        const sinAplicar: FilaRecalculo[] = [];
        for (const fila of pagina) {
          if (!(await this.aplicarRecalculo(tx, fila, cambio))) {
            sinAplicar.push(fila);
          }
        }
        return sinAplicar;
      });
      if (resultado === null) {
        return false;
      }
      conflictos = resultado;
    } catch {
      // Una nota con problemas no debe frenar a las demás: la página se rehace nota por nota
      conflictos = pagina;
    }
    for (const fila of conflictos) {
      await this.reintentarFila(fila.id, cambio);
    }
    return true;
  }

  /** Relee la nota y recalcula con sus aportes actuales, hasta 3 veces. Nunca lanza: solo registra el id. */
  private async reintentarFila(id: string, cambio: CambioPonderaciones): Promise<void> {
    try {
      for (let intento = 0; intento < INTENTOS_POR_FILA; intento++) {
        const fila = await this.prisma.calificacion.findFirst({ where: { id, periodo: { cerrado: false } }, select: seleccionRecalculo });
        if (fila === null) {
          return;
        }
        const terminado = await this.prisma.$transaction(
          async (tx) => !(await this.sigueVigente(tx, cambio.version)) || this.aplicarRecalculo(tx, fila, cambio),
        );
        if (terminado) {
          return;
        }
      }
      this.registro.warn(`La calificación ${id} cambió en cada intento: no se recalculó con las ponderaciones nuevas.`);
    } catch {
      this.registro.warn(`No se pudo recalcular la calificación ${id}.`);
    }
  }

  /** True si la nota quedó al día; false si la versión ya no coincide (alguien la guardó a la vez). */
  private async aplicarRecalculo(tx: Prisma.TransactionClient, fila: FilaRecalculo, { ponderaciones, usuarioId }: CambioPonderaciones): Promise<boolean> {
    const aNumero = (valor: Prisma.Decimal | null): number | undefined => (valor === null ? undefined : valor.toNumber());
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
    // Si el cálculo no cambia nada no se escribe: así no se invalida la versión que ve cada docente
    if (fila.notaFinal?.toNumber() === resultado.notaFinal && fila.cualitativo === resultado.cualitativo) {
      return true;
    }
    const { count } = await tx.calificacion.updateMany({
      // El trimestre se vuelve a comprobar: si se cerró mientras tanto, sus notas ya no se tocan (RN-18)
      where: { id: fila.id, version: fila.version, periodo: { cerrado: false } },
      data: { notaFinal: resultado.notaFinal, cualitativo: resultado.cualitativo, version: { increment: 1 } },
    });
    if (count === 0) {
      return false;
    }
    const anterior = instantaneaNota(fila);
    await registrarCambioAcademico(tx, 'CALIFICACION', fila.id, 'UPDATE', anterior, { ...anterior, notaFinal: resultado.notaFinal, cualitativo: resultado.cualitativo }, usuarioId);
    // A un estudiante retirado o dado de baja no se le avisa: tampoco se le puede guardar una nota
    if (fila.matricula.estado !== 'ACTIVA' || !fila.matricula.estudiante.activo) {
      return true;
    }
    await emitirPromedioBajoSiCruza(tx, {
      matriculaId: fila.matriculaId,
      asignacionId: fila.asignacionId,
      trimestre: fila.periodo.numero,
      anterior: fila.notaFinal === null ? null : fila.notaFinal.toNumber(),
      nueva: resultado.notaFinal,
    });
    return true;
  }
}
