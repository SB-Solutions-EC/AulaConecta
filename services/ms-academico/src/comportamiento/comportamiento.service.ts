import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi, ExcepcionConflictoVersion } from '../comun/excepcion-api';
import {
  CLAVES_INDICADORES_COMPORTAMIENTO,
  calcularComportamiento,
  type IndicadoresComportamiento,
  PUNTAJE_POR_ESCALA,
} from '../generado/calculo-notas';
import { Prisma } from '../generado/prisma/client';
import { circuloDe } from '../personas/circulo';
import { FiltroComportamientos, SolicitudComportamiento } from './solicitudes.dto';
import { exigirPeriodoAbierto } from '../comun/periodo-abierto';

// Comportamiento (RF-22). Reglas:
//  - la nota y el cualitativo los calcula el servidor con packages/calculo-notas: el cliente no los envía;
//  - solo se guarda una evaluación completa (los nueve indicadores); con menos, es solo vista previa en la PWA;
//  - registra el DOCENTE que dicta alguna materia en el curso de la matrícula;
//  - el ADMIN ve todo; el DOCENTE, los estudiantes de sus cursos; el ESTUDIANTE y el REPRESENTANTE, los suyos.

export interface Comportamiento {
  id: string;
  matriculaId: string;
  estudianteId: string;
  nombreEstudiante: string;
  trimestre: number;
  indicadores: IndicadoresComportamiento;
  nota: number;
  cualitativo: string;
  descripcion: string;
  version: number;
}

const conRelaciones = {
  periodo: { select: { numero: true } },
  matricula: { select: { estudianteId: true, estudiante: { select: { nombres: true, apellidos: true } } } },
} as const;
type Fila = Prisma.ComportamientoGetPayload<{ include: typeof conRelaciones }>;

const ESCALAS_VALIDAS = Object.keys(PUNTAJE_POR_ESCALA);
const CAMPOS_EDITABLES = ['indicadores'] as const;
const denegado = (): ExcepcionApi => new ExcepcionApi(403, 'ACCESO_DENEGADO', 'Solo el docente que dicta en este curso puede registrar el comportamiento.');

const aRespuesta = (fila: Fila): Comportamiento => ({
  id: fila.id,
  matriculaId: fila.matriculaId,
  estudianteId: fila.matricula.estudianteId,
  nombreEstudiante: `${fila.matricula.estudiante.nombres} ${fila.matricula.estudiante.apellidos}`,
  trimestre: fila.periodo.numero,
  indicadores: fila.indicadores as IndicadoresComportamiento,
  nota: fila.nota.toNumber(),
  cualitativo: fila.cualitativo,
  descripcion: fila.descripcion,
  version: fila.version,
});

const TRIMESTRE_CERRADO = 'El trimestre está cerrado: el comportamiento ya no se puede cambiar.';

@Injectable()
export class ServicioComportamiento {
  constructor(private readonly prisma: PrismaService) {}

  /** Lo que el usuario puede ver; null = sin límite (ADMIN). */
  private async alcance(usuario: UsuarioToken): Promise<Prisma.ComportamientoWhereInput | null> {
    if (usuario.roles.includes('ADMIN')) {
      return null;
    }
    const condiciones: Prisma.ComportamientoWhereInput[] = [];
    if (usuario.roles.includes('DOCENTE')) {
      const asignaciones = await this.prisma.asignacion.findMany({ where: { docente: { usuarioId: usuario.id } }, select: { cursoId: true } });
      const cursoIds = [...new Set(asignaciones.map((a) => a.cursoId))];
      if (cursoIds.length > 0) {
        condiciones.push({ matricula: { cursoId: { in: cursoIds } } });
      }
    }
    if (usuario.roles.includes('ESTUDIANTE') || usuario.roles.includes('REPRESENTANTE')) {
      const circulo = await circuloDe(this.prisma, usuario);
      const estudiantes = circulo?.estudiantes ?? [];
      if (estudiantes.length > 0) {
        condiciones.push({ matricula: { estudianteId: { in: estudiantes } } });
      }
    }
    // OR vacío: no devuelve nada
    return { OR: condiciones };
  }

  async listar(filtro: FiltroComportamientos, usuario: UsuarioToken): Promise<Comportamiento[]> {
    const alcance = await this.alcance(usuario);
    const filas = await this.prisma.comportamiento.findMany({
      where: {
        AND: [
          alcance ?? {},
          filtro.matriculaId ? { matriculaId: filtro.matriculaId } : {},
          filtro.trimestre ? { periodo: { numero: filtro.trimestre } } : {},
        ],
      },
      include: conRelaciones,
      orderBy: [{ periodo: { numero: 'asc' } }, { matriculaId: 'asc' }],
    });
    return filas.map(aRespuesta);
  }

  /** Registra o actualiza el comportamiento del trimestre y lo recalcula en el servidor. */
  async guardar(solicitud: SolicitudComportamiento, usuario: UsuarioToken): Promise<Comportamiento> {
    const matricula = await this.prisma.matricula.findUnique({
      where: { id: solicitud.matriculaId },
      include: { curso: { select: { anioLectivoId: true } } },
    });
    if (!matricula || matricula.estado !== 'ACTIVA') {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El estudiante no tiene una matrícula activa.');
    }
    const dicta = await this.prisma.asignacion.findFirst({
      where: { cursoId: matricula.cursoId, docente: { usuarioId: usuario.id } },
      select: { id: true },
    });
    if (!dicta) {
      throw denegado();
    }

    // Exactamente los nueve indicadores, cada uno con una escala válida
    const indicadores = solicitud.indicadores;
    const claves = Object.keys(indicadores);
    const correctos = claves.length === CLAVES_INDICADORES_COMPORTAMIENTO.length
      && CLAVES_INDICADORES_COMPORTAMIENTO.every((clave) => typeof indicadores[clave] === 'string' && ESCALAS_VALIDAS.includes(indicadores[clave] as string));
    if (!correctos) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'Evalúa los nueve indicadores con SIEMPRE, FRECUENTEMENTE, OCASIONALMENTE o NUNCA.');
    }
    const limpios = Object.fromEntries(CLAVES_INDICADORES_COMPORTAMIENTO.map((clave) => [clave, indicadores[clave]])) as IndicadoresComportamiento;

    const periodo = await this.prisma.periodo.findUnique({
      where: { anioLectivoId_numero: { anioLectivoId: matricula.curso.anioLectivoId, numero: solicitud.trimestre } },
    });
    if (!periodo) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'El trimestre no está configurado en el año lectivo.');
    }
    if (periodo.cerrado) {
      throw new ExcepcionApi(409, 'TRIMESTRE_CERRADO', TRIMESTRE_CERRADO);
    }

    const resultado = calcularComportamiento(limpios);
    if (!resultado.completo || resultado.nota === null || !resultado.cualitativo || !resultado.descripcion) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'La evaluación no está completa.');
    }
    const datos = {
      indicadores: limpios as unknown as Prisma.InputJsonValue,
      nota: resultado.nota,
      cualitativo: resultado.cualitativo,
      descripcion: resultado.descripcion,
      actualizadoPor: usuario.id,
    };

    const clave = { matriculaId: matricula.id, periodoId: periodo.id };
    const actual = await this.prisma.comportamiento.findUnique({ where: { matriculaId_periodoId: clave }, include: conRelaciones });

    if (!actual) {
      if (solicitud.version !== 0) {
        throw new ExcepcionApi(409, 'CONFLICTO_VERSION', 'El comportamiento no existe: envía version 0 para crearlo.');
      }
      const creada = await this.prisma.$transaction(async (tx) => {
        await exigirPeriodoAbierto(tx, periodo.id, TRIMESTRE_CERRADO);
        return tx.comportamiento.create({ data: { id: solicitud.id ?? randomUUID(), ...clave, ...datos }, include: conRelaciones });
      });
      return aRespuesta(creada);
    }
    if (solicitud.id && solicitud.id !== actual.id) {
      throw new ExcepcionApi(409, 'CONFLICTO_VERSION', 'Ya existe otra evaluación para ese estudiante y trimestre.');
    }
    // Bloqueo optimista: solo se actualiza si nadie la cambió desde la versión que el docente vio
    const { count } = await this.prisma.$transaction(async (tx) => {
      await exigirPeriodoAbierto(tx, periodo.id, TRIMESTRE_CERRADO);
      return tx.comportamiento.updateMany({
        where: { id: actual.id, version: solicitud.version },
        data: { ...datos, version: { increment: 1 } },
      });
    });
    if (count === 0) {
      throw await this.conflicto(actual.id, solicitud.version, limpios);
    }
    return aRespuesta(await this.prisma.comportamiento.findUniqueOrThrow({ where: { id: actual.id }, include: conRelaciones }));
  }

  private async conflicto(id: string, versionEnviada: number, enviados: IndicadoresComportamiento): Promise<ExcepcionConflictoVersion> {
    const fila = await this.prisma.comportamiento.findUniqueOrThrow({ where: { id }, include: conRelaciones });
    const servidor = aRespuesta(fila);
    const cambiados = JSON.stringify(servidor.indicadores) !== JSON.stringify(enviados) ? [...CAMPOS_EDITABLES] : [];
    return new ExcepcionConflictoVersion({
      status: 'CONFLICT',
      entityId: id,
      baseVersion: versionEnviada,
      serverVersion: servidor.version,
      serverData: { ...servidor },
      serverUpdatedBy: fila.actualizadoPor,
      serverUpdatedAt: (fila.actualizadoEn ?? fila.creadoEn).toISOString(),
      conflictingFields: cambiados,
    });
  }
}
