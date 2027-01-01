import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../base-datos/prisma.service';
import { CacheTablero } from '../cache/cache-tablero.service';
import { ExcepcionApi, ExcepcionConflictoVersion } from '../comun/excepcion-api';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { calcularCalificacionInmediata, truncarADosDecimales } from '../generado/calculo-notas';
import { Prisma } from '../generado/prisma/client';
import { emitirPromedioBajoSiCruza } from '../outbox/eventos';
import { circuloDe } from '../personas/circulo';
import { exigirPeriodoAbierto } from '../comun/periodo-abierto';
import { instantaneaNota, registrarCambioAcademico } from '../auditoria/auditoria-academica';
import { ServicioParametros } from '../parametros/parametros.service';
import { FiltroCalificaciones, SolicitudCalificacion } from './solicitudes.dto';

// Calificaciones (RF-17, RF-18, T1118-M). La nota final la calcula SIEMPRE el servidor con
// packages/calculo-notas, el mismo motor que usa la PWA: lo que el cliente calcula solo es una vista previa.

export interface Calificacion {
  id: string;
  asignacionId: string;
  matriculaId: string;
  trimestre: number;
  aportesBloque1: number[];
  aportesBloque2: number[];
  refuerzo: number | null;
  notaProyecto: number;
  notaExamen: number;
  notaFinal: number | null;
  cualitativo: string | null;
  version: number;
}

const TRIMESTRE_CERRADO = 'El trimestre está cerrado: sus notas ya no se pueden cambiar.';

export const conPeriodo = { periodo: { select: { numero: true } } } as const;
type FilaCalificacion = Prisma.CalificacionGetPayload<{ include: typeof conPeriodo }>;

const numero = (valor: Prisma.Decimal | null): number | null => (valor === null ? null : valor.toNumber());

export function aRespuesta(fila: FilaCalificacion): Calificacion {
  return {
    id: fila.id,
    asignacionId: fila.asignacionId,
    matriculaId: fila.matriculaId,
    trimestre: fila.periodo.numero,
    aportesBloque1: fila.aportesBloque1.map((v) => v.toNumber()),
    aportesBloque2: fila.aportesBloque2.map((v) => v.toNumber()),
    refuerzo: numero(fila.refuerzo),
    notaProyecto: numero(fila.notaProyecto) ?? 0,
    notaExamen: numero(fila.notaExamen) ?? 0,
    notaFinal: numero(fila.notaFinal),
    cualitativo: fila.cualitativo,
    version: fila.version,
  };
}

const CAMPOS_EDITABLES = ['aportesBloque1', 'aportesBloque2', 'refuerzo', 'notaProyecto', 'notaExamen'] as const;

// El mismo 403 para una asignación ajena y una inexistente: no se puede averiguar cuáles existen
const accesoDenegado = (): ExcepcionApi => new ExcepcionApi(403, 'ACCESO_DENEGADO', 'Solo el docente de la materia puede calificar.');
const sinAccesoLectura = (): ExcepcionApi => new ExcepcionApi(403, 'ACCESO_DENEGADO', 'No tienes permiso para ver estas calificaciones.');

@Injectable()
export class ServicioCalificaciones {
  constructor(private readonly prisma: PrismaService, private readonly parametros: ServicioParametros, private readonly cache: CacheTablero) {}

  /** Registra o actualiza la calificación trimestral y la recalcula en el servidor. */
  async guardar(solicitud: SolicitudCalificacion, usuario: UsuarioToken): Promise<Calificacion> {
    const guardada = await this.registrar(solicitud, usuario);
    // El tablero del administrador agrega las notas: el guardado deja de valer (T1202-A)
    await this.cache.invalidar();
    return guardada;
  }

  private async registrar(solicitud: SolicitudCalificacion, usuario: UsuarioToken): Promise<Calificacion> {
    // Sin aportes la nota no se puede calcular, salvo que haya refuerzo (caso válido del libro oficial, L10)
    const sinRefuerzo = solicitud.refuerzo === null || solicitud.refuerzo === undefined;
    if (solicitud.aportesBloque1.length === 0 && solicitud.aportesBloque2.length === 0 && sinRefuerzo) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'Registra al menos un aporte o un refuerzo.');
    }
    const asignacion = await this.prisma.asignacion.findUnique({
      where: { id: solicitud.asignacionId },
      include: { docente: { select: { usuarioId: true } }, curso: { select: { anioLectivoId: true } } },
    });
    // Solo el docente de ESTA materia en ESTE curso; la identidad sale únicamente del token
    if (!asignacion || asignacion.docente.usuarioId !== usuario.id) {
      throw accesoDenegado();
    }
    const matricula = await this.prisma.matricula.findUnique({ where: { id: solicitud.matriculaId }, include: { estudiante: { select: { activo: true } } } });
    if (!matricula || matricula.cursoId !== asignacion.cursoId || matricula.estado !== 'ACTIVA' || !matricula.estudiante.activo) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El estudiante no tiene una matrícula activa en el curso de la asignación.');
    }
    const periodo = await this.prisma.periodo.findUnique({
      where: { anioLectivoId_numero: { anioLectivoId: asignacion.curso.anioLectivoId, numero: solicitud.trimestre } },
    });
    if (!periodo) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El trimestre no está configurado en el año lectivo.');
    }
    // Trimestre cerrado: las notas quedan bloqueadas (RN-18)
    if (periodo.cerrado) {
      throw new ExcepcionApi(409, 'TRIMESTRE_CERRADO', TRIMESTRE_CERRADO);
    }

    // Evento de promedio bajo (T1223-M): se escribe en la misma transacción que la nota
    const avisoBase = { matriculaId: matricula.id, asignacionId: asignacion.id, trimestre: periodo.numero };
    const clave = { matriculaId: matricula.id, asignacionId: asignacion.id, periodoId: periodo.id };
    const actual = await this.prisma.calificacion.findUnique({ where: { matriculaId_asignacionId_periodoId: clave }, include: conPeriodo });

    // Dentro de la transacción que escribe: ni el cierre del trimestre ni un cambio de ponderaciones se cuelan
    const calcular = async (tx: Prisma.TransactionClient) => {
      const ponderaciones = await this.parametros.ponderacionesBloqueadas(tx);
      await exigirPeriodoAbierto(tx, periodo.id, TRIMESTRE_CERRADO);
      const resultado = calcularCalificacionInmediata(solicitud, ponderaciones);
      return {
        aportesBloque1: solicitud.aportesBloque1,
        aportesBloque2: solicitud.aportesBloque2,
        refuerzo: solicitud.refuerzo ?? null,
        notaProyecto: solicitud.notaProyecto,
        notaExamen: solicitud.notaExamen,
        promedioAportes: resultado.promedioConRefuerzo === null ? null : truncarADosDecimales(resultado.promedioConRefuerzo),
        notaFinal: resultado.notaFinal,
        cualitativo: resultado.cualitativo,
        actualizadoPor: usuario.id,
      };
    };

    if (!actual) {
      if (solicitud.version !== 0) {
        throw new ExcepcionApi(409, 'CONFLICTO', 'La calificación no existe: envía version 0 para crearla.');
      }
      return this.prisma.$transaction(async (tx) => {
        const datos = await calcular(tx);
        const creada = await tx.calificacion.create({ data: { id: solicitud.id ?? randomUUID(), ...clave, ...datos }, include: conPeriodo });
        await registrarCambioAcademico(tx, 'CALIFICACION', creada.id, 'CREATE', null, instantaneaNota(creada), usuario.id);
        await emitirPromedioBajoSiCruza(tx, { ...avisoBase, nueva: datos.notaFinal, anterior: null });
        return aRespuesta(creada);
      });
    }
    if (solicitud.id && solicitud.id !== actual.id) {
      throw new ExcepcionApi(409, 'CONFLICTO', 'Ya existe otra calificación para ese estudiante, materia y trimestre.');
    }
    // Bloqueo optimista: solo se actualiza si nadie la cambió desde la versión que el docente vio
    return this.prisma.$transaction(async (tx) => {
      const datos = await calcular(tx);
      const { count } = await tx.calificacion.updateMany({
        where: { id: actual.id, version: solicitud.version },
        data: { ...datos, version: { increment: 1 } },
      });
      if (count === 0) {
        throw await this.conflicto(actual.id, solicitud);
      }
      const nueva = await tx.calificacion.findUniqueOrThrow({ where: { id: actual.id }, include: conPeriodo });
      await registrarCambioAcademico(tx, 'CALIFICACION', nueva.id, 'UPDATE', instantaneaNota(actual), instantaneaNota(nueva), usuario.id);
      await emitirPromedioBajoSiCruza(tx, { ...avisoBase, nueva: datos.notaFinal, anterior: numero(actual.notaFinal) });
      return aRespuesta(nueva);
    });
  }

  private async conflicto(id: string, solicitud: SolicitudCalificacion): Promise<ExcepcionConflictoVersion> {
    const fila = await this.prisma.calificacion.findUniqueOrThrow({ where: { id }, include: conPeriodo });
    const servidor = aRespuesta(fila);
    const enviado: Record<(typeof CAMPOS_EDITABLES)[number], unknown> = {
      aportesBloque1: solicitud.aportesBloque1,
      aportesBloque2: solicitud.aportesBloque2,
      refuerzo: solicitud.refuerzo ?? null,
      notaProyecto: solicitud.notaProyecto,
      notaExamen: solicitud.notaExamen,
    };
    return new ExcepcionConflictoVersion({
      status: 'CONFLICT',
      entityId: id,
      baseVersion: solicitud.version,
      serverVersion: servidor.version,
      serverData: { ...servidor },
      serverUpdatedBy: fila.actualizadoPor,
      serverUpdatedAt: (fila.actualizadoEn ?? fila.creadoEn).toISOString(),
      conflictingFields: CAMPOS_EDITABLES.filter((campo) => JSON.stringify(servidor[campo]) !== JSON.stringify(enviado[campo])),
    });
  }

  /**
   * Libreta filtrada por rol: el docente ve solo sus materias, el estudiante solo lo suyo y el
   * administrador todo. Pedir una asignación o una matrícula ajena da 403 (T1118-A). El representante
   * verá a sus representados cuando exista la representación (T1111-M); mientras tanto, sin filtro
   * recibe una lista vacía y con filtro, 403: nunca datos ajenos.
   */
  async listar(filtro: FiltroCalificaciones, usuario: UsuarioToken): Promise<Calificacion[]> {
    const esAdmin = usuario.roles.includes('ADMIN');
    if (!esAdmin && filtro.asignacionId && !(await this.esDocenteDe(filtro.asignacionId, usuario))) {
      throw sinAccesoLectura();
    }
    if (!esAdmin && filtro.matriculaId && !(await this.puedeVerMatricula(filtro.matriculaId, usuario))) {
      throw sinAccesoLectura();
    }

    const condiciones: Prisma.CalificacionWhereInput[] = [];
    if (filtro.asignacionId) {
      condiciones.push({ asignacionId: filtro.asignacionId });
    }
    if (filtro.matriculaId) {
      condiciones.push({ matriculaId: filtro.matriculaId });
    }
    if (filtro.trimestre) {
      condiciones.push({ periodo: { numero: Number(filtro.trimestre) } });
    }

    if (!esAdmin) {
      const permitidas: Prisma.CalificacionWhereInput[] = [];
      if (usuario.roles.includes('DOCENTE')) {
        permitidas.push({ asignacion: { docente: { usuarioId: usuario.id } } });
      }
      // El estudiante ve sus notas y el representante, las de sus representados (T1111-M, RNF-04)
      if (usuario.roles.includes('ESTUDIANTE') || usuario.roles.includes('REPRESENTANTE')) {
        const circulo = await circuloDe(this.prisma, usuario);
        permitidas.push({ matricula: { estudianteId: { in: circulo?.estudiantes ?? [] } } });
      }
      if (permitidas.length === 0) {
        return [];
      }
      condiciones.push({ OR: permitidas });
    }

    const filas = await this.prisma.calificacion.findMany({
      where: { AND: condiciones },
      include: conPeriodo,
      orderBy: [{ asignacionId: 'asc' }, { periodo: { numero: 'asc' } }, { matriculaId: 'asc' }],
      take: 2000,
    });
    return filas.map(aRespuesta);
  }

  private async esDocenteDe(asignacionId: string, usuario: UsuarioToken): Promise<boolean> {
    if (!usuario.roles.includes('DOCENTE')) {
      return false;
    }
    const cantidad = await this.prisma.asignacion.count({ where: { id: asignacionId, docente: { usuarioId: usuario.id } } });
    return cantidad > 0;
  }

  /** El estudiante o su representante (su círculo), para la matrícula; el docente, las de un curso donde dicta clases. */
  private async puedeVerMatricula(matriculaId: string, usuario: UsuarioToken): Promise<boolean> {
    const matricula = await this.prisma.matricula.findUnique({
      where: { id: matriculaId },
      select: { cursoId: true, estudianteId: true },
    });
    if (!matricula) {
      return false;
    }
    if (usuario.roles.includes('ESTUDIANTE') || usuario.roles.includes('REPRESENTANTE')) {
      const circulo = await circuloDe(this.prisma, usuario);
      if (circulo?.estudiantes.includes(matricula.estudianteId)) {
        return true;
      }
    }
    if (usuario.roles.includes('DOCENTE')) {
      const cantidad = await this.prisma.asignacion.count({ where: { cursoId: matricula.cursoId, docente: { usuarioId: usuario.id } } });
      return cantidad > 0;
    }
    return false;
  }
}
