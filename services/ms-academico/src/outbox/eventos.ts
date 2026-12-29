import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../generado/prisma/client';

// Eventos de la outbox que consume ms-notificaciones (T1223-M, RF-30, RF-31, RF-35). El contrato lo fija el
// consumidor (services/ms-notificaciones/app/avisos.py): una fila por cada representante del estudiante, con su
// nombre en `representante`. Nunca viajan notas, cédulas ni teléfonos (RNF-05): el aviso solo dice qué pasó.

export const EXCHANGE_EVENTOS = 'aulaconecta.eventos';
export const TIPO_PROMEDIO_BAJO = 'academico.promedio_bajo';
export const TIPO_FALTA_REGISTRADA = 'academico.falta_registrada';
export const TIPOS_DE_EVENTO: readonly string[] = [TIPO_PROMEDIO_BAJO, TIPO_FALTA_REGISTRADA];

/** Bajo esta nota el promedio es insuficiente. */
export const NOTA_MINIMA_APROBATORIA = 7;
export const LARGO_MAXIMO_VARIABLE = 100;
const MAXIMO_REPRESENTANTES = 10;
const FORMATO_PERIODO = /^[A-Za-z0-9._-]{1,40}$/;

const registro = new Logger('Outbox');

// Lo que el consumidor rechaza dentro de una variable: control y formato, enlaces, correos, 7+ dígitos y notas
const CONTROL_Y_FORMATO = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
const ENLACES = /(?:https?:\/\/|www\.)\S*/gi;
const CORREOS = /\S+@\S+\.\S+/g;
const NUMEROS_LARGOS = /\d{7,}/g;
const NOTAS = /\d{1,2}[.,]\d{1,2}/g;
const ESPACIOS = /\s+/g;

/** Una variable de la plantilla: 1 a 100 caracteres sin nada que el RNF-05 prohíba. Null si no queda nada utilizable. */
export function normalizarVariable(valor: string): string | null {
  const limpio = valor
    .replace(CONTROL_Y_FORMATO, ' ')
    .replace(ENLACES, ' ')
    .replace(CORREOS, ' ')
    .replace(NUMEROS_LARGOS, ' ')
    .replace(NOTAS, ' ')
    .replace(ESPACIOS, ' ')
    .trim()
    .slice(0, LARGO_MAXIMO_VARIABLE)
    .trim();
  return limpio === '' ? null : limpio;
}

/** El aviso sale al pasar de "sin nota baja" a "nota baja": guardar de nuevo una nota ya baja no repite el evento. */
export function cruzaPromedioBajo(anterior: number | null, nueva: number | null): boolean {
  if (nueva === null || nueva >= NOTA_MINIMA_APROBATORIA) {
    return false;
  }
  return anterior === null || anterior >= NOTA_MINIMA_APROBATORIA;
}

export interface PeriodoFechas {
  numero: number;
  fechaInicio: Date;
  fechaFin: Date;
}

/**
 * Trimestre de una fecha AAAA-MM-DD: el que la contiene; en un hueco entre trimestres, el último que ya empezó.
 * Si la fecha es anterior al primer trimestre no hay trimestre y el aviso no se genera.
 */
export function periodoDeFecha(periodos: PeriodoFechas[], fecha: string): number | null {
  const instante = new Date(`${fecha}T00:00:00Z`).getTime();
  const empezados = periodos.filter((periodo) => periodo.fechaInicio.getTime() <= instante).sort((a, b) => a.numero - b.numero);
  const contenedor = empezados.find((periodo) => periodo.fechaFin.getTime() >= instante);
  return (contenedor ?? empezados.at(-1))?.numero ?? null;
}

export interface FilaEvento {
  id: string;
  tipo: string;
  payload: Record<string, string>;
}

export interface BaseEvento {
  estudianteId: string;
  periodo: string;
  estudiante: string;
  materia: string;
}

export interface RepresentanteEvento {
  id: string;
  nombre: string;
}

const aFechaVisible = (dia: string): string => dia.split('-').reverse().join('/');

function filaDe(tipo: string, base: BaseEvento, representante: RepresentanteEvento, extras: { dia?: string }): FilaEvento | null {
  const nombre = normalizarVariable(representante.nombre);
  if (nombre === null) {
    registro.warn(`Evento ${tipo} omitido: el nombre de un representante no es válido.`);
    return null;
  }
  const payload: Record<string, string> = {
    estudianteId: base.estudianteId,
    representanteId: representante.id,
    periodo: base.periodo,
    representante: nombre,
    estudiante: base.estudiante,
    materia: base.materia,
  };
  if (extras.dia !== undefined) {
    payload.fecha = aFechaVisible(extras.dia);
    payload.dia = extras.dia;
  }
  return { id: randomUUID(), tipo, payload };
}

/** Un evento por representante. La base se normaliza una sola vez; si no es válida no se escribe nada. */
export function construirEventos(tipo: string, base: BaseEvento, representantes: RepresentanteEvento[], extras: { dia?: string }): FilaEvento[] {
  const estudiante = normalizarVariable(base.estudiante);
  const materia = normalizarVariable(base.materia);
  if (estudiante === null || materia === null || !FORMATO_PERIODO.test(base.periodo)) {
    registro.warn(`Evento ${tipo} omitido: el estudiante, la materia o el periodo no son válidos.`);
    return [];
  }
  const normalizada = { ...base, estudiante, materia };
  return representantes.flatMap((representante) => filaDe(tipo, normalizada, representante, extras) ?? []);
}

interface Contexto {
  estudianteId: string;
  estudiante: string;
  materia: string;
  anioLectivoId: string;
  anioLectivo: string;
  representantes: RepresentanteEvento[];
}

async function cargarContexto(tx: Prisma.TransactionClient, matriculaId: string, asignacionId: string): Promise<Contexto> {
  const matricula = await tx.matricula.findUniqueOrThrow({
    where: { id: matriculaId },
    select: { estudiante: { select: { id: true, nombres: true, apellidos: true } } },
  });
  const asignacion = await tx.asignacion.findUniqueOrThrow({
    where: { id: asignacionId },
    select: { materia: { select: { nombre: true } }, curso: { select: { anioLectivoId: true, anioLectivo: { select: { nombre: true } } } } },
  });
  const representaciones = await tx.representacion.findMany({
    // Un representante dado de baja ya no recibe avisos
    where: { estudianteId: matricula.estudiante.id, representante: { activo: true } },
    select: { representante: { select: { id: true, nombres: true, apellidos: true } } },
    orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
    take: MAXIMO_REPRESENTANTES,
  });
  return {
    estudianteId: matricula.estudiante.id,
    estudiante: `${matricula.estudiante.nombres} ${matricula.estudiante.apellidos}`,
    materia: asignacion.materia.nombre,
    anioLectivoId: asignacion.curso.anioLectivoId,
    anioLectivo: asignacion.curso.anioLectivo.nombre,
    representantes: representaciones.map(({ representante }) => ({ id: representante.id, nombre: `${representante.nombres} ${representante.apellidos}` })),
  };
}

async function escribir(tx: Prisma.TransactionClient, tipo: string, contexto: Contexto, trimestre: number, extras: { dia?: string }): Promise<void> {
  const base = { estudianteId: contexto.estudianteId, periodo: `${contexto.anioLectivo}-T${trimestre}`, estudiante: contexto.estudiante, materia: contexto.materia };
  const filas = construirEventos(tipo, base, contexto.representantes, extras);
  if (filas.length > 0) {
    await tx.outbox.createMany({ data: filas.map((fila) => ({ id: fila.id, tipo: fila.tipo, payload: fila.payload })) });
  }
}

export interface DatosPromedio {
  matriculaId: string;
  asignacionId: string;
  trimestre: number;
  anterior: number | null;
  nueva: number | null;
}

/** En la misma transacción que la nota: escribe el evento solo si el promedio cruza por debajo de 7. */
export async function emitirPromedioBajoSiCruza(tx: Prisma.TransactionClient, datos: DatosPromedio): Promise<void> {
  if (!cruzaPromedioBajo(datos.anterior, datos.nueva)) {
    return;
  }
  const contexto = await cargarContexto(tx, datos.matriculaId, datos.asignacionId);
  await escribir(tx, TIPO_PROMEDIO_BAJO, contexto, datos.trimestre, {});
}

export interface DatosFalta {
  matriculaId: string;
  asignacionId: string;
  /** AAAA-MM-DD */
  fecha: string;
}

/** En la misma transacción que la falta. El trimestre sale de la fecha (ver periodoDeFecha). */
export async function emitirFaltaRegistrada(tx: Prisma.TransactionClient, datos: DatosFalta): Promise<void> {
  const contexto = await cargarContexto(tx, datos.matriculaId, datos.asignacionId);
  const periodos = await tx.periodo.findMany({ where: { anioLectivoId: contexto.anioLectivoId }, select: { numero: true, fechaInicio: true, fechaFin: true } });
  const trimestre = periodoDeFecha(periodos, datos.fecha);
  if (trimestre === null) {
    registro.warn('Evento academico.falta_registrada omitido: la fecha no cae en ningún trimestre del año lectivo.');
    return;
  }
  await escribir(tx, TIPO_FALTA_REGISTRADA, contexto, trimestre, { dia: datos.fecha });
}
