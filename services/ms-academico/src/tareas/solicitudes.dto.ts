import { IsIn, IsInt, Max, Min, ValidateIf } from 'class-validator';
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
