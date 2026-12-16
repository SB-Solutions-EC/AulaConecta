import { IsIn, IsInt, IsNumber, Max, Min, ValidateIf } from 'class-validator';
import { EnlaceSeguro, FechaCalendario, Identificador, Opcional, TextoLibre } from '../comun/validadores';

// Cuerpos y filtros de /tareas (RF-19) según openapi/ms-academico.yaml (SolicitudTarea) y la
// implementación de referencia de la suite de autorización y saneamiento de texto (T1119-A).

export const TIPOS_TAREA = ['TAREA', 'PRUEBA', 'PROYECTO'] as const;
export type TipoTarea = (typeof TIPOS_TAREA)[number];

/** Opcional que también admite null explícito (el contrato lo permite en estos campos). */
const SiHayValor = (): PropertyDecorator => ValidateIf((_objeto: object, valor: unknown) => valor !== undefined && valor !== null);

export class SolicitudTarea {
  @Opcional() @Identificador() id?: string;
  @Identificador() asignacionId!: string;
  @Identificador() periodoId!: string;
  @IsIn(TIPOS_TAREA, { message: 'tipo debe ser TAREA, PRUEBA o PROYECTO' }) tipo!: TipoTarea;
  /** Bloque de aportes al que suma (RF-17); nulo si no es aporte. */
  @SiHayValor()
  @IsInt({ message: 'bloque debe ser 1 o 2' })
  @Min(1, { message: 'bloque debe ser 1 o 2' })
  @Max(2, { message: 'bloque debe ser 1 o 2' })
  bloque?: number | null;
  /** Texto literal: no se "limpia" de HTML; la PWA lo muestra como texto. */
  @TextoLibre(150, { minimo: 2 }) titulo!: string;
  @SiHayValor() @TextoLibre(2000, { multilinea: true }) descripcion?: string | null;
  @FechaCalendario() fechaEntrega!: string;
  /** Solo http(s): ningún vínculo puede ejecutar código (javascript:, data:...). */
  @SiHayValor() @EnlaceSeguro() enlaceRecurso?: string | null;
}

/** ?asignacionId= (obligatorio: el calendario es por materia y curso). */
export class FiltroTareas {
  @Identificador() asignacionId!: string;
}

/** :id de /tareas/{id}/entregas (un id que no sea UUID responde 400, nunca llega a la base). */
export class ParametroTarea {
  @Identificador() id!: string;
}

/** Nota y retroalimentación del docente (RF-20). La matrícula identifica al estudiante; nada más del cuerpo. */
export class SolicitudEntrega {
  @Opcional() @Identificador() id?: string;
  @Identificador() matriculaId!: string;
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 }, { message: 'nota debe ser un número con hasta dos decimales' })
  @Min(0, { message: 'nota debe estar entre 0 y 10' })
  @Max(10, { message: 'nota debe estar entre 0 y 10' })
  nota!: number;
  /** Texto literal: no se "limpia" de HTML; la PWA lo muestra como texto. */
  @SiHayValor() @TextoLibre(1000, { multilinea: true }) retroalimentacion?: string | null;
  /** Versión vigente (0 si todavía no hay nota); con una vieja responde 409. */
  @IsInt({ message: 'version debe ser un entero' }) @Min(0, { message: 'version no puede ser negativa' }) version!: number;
}
