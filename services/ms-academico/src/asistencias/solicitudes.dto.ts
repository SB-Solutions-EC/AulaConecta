import { IsBoolean, IsIn, IsInt, Min, ValidateIf } from 'class-validator';
import { FechaCalendario, Identificador, Opcional, TextoLibre } from '../comun/validadores';

// Asistencia y justificación (RF-21, CU-14, CU-19) según openapi/ms-academico.yaml. El motivo es texto literal.

export const ESTADOS_ASISTENCIA = ['PRESENTE', 'FALTA', 'ATRASO', 'JUSTIFICADA'] as const;
export type EstadoAsistencia = (typeof ESTADOS_ASISTENCIA)[number];

const SiHayValor = (): PropertyDecorator => ValidateIf((_objeto: object, valor: unknown) => valor !== undefined && valor !== null);

export class SolicitudAsistencia {
  @Opcional() @Identificador() id?: string;
  @Identificador() asignacionId!: string;
  @Identificador() matriculaId!: string;
  @FechaCalendario() fecha!: string;
  @IsIn(ESTADOS_ASISTENCIA, { message: 'estado debe ser PRESENTE, FALTA, ATRASO o JUSTIFICADA' }) estado!: EstadoAsistencia;
  /** Obligatorio para JUSTIFICADA si el estudiante no lo pidió antes. */
  @SiHayValor() @TextoLibre(255, { minimo: 3, multilinea: true }) justificacion?: string | null;
  /** Necesario para volver a marcar FALTA una falta ya justificada (excepción de RF-21). */
  @Opcional() @IsBoolean({ message: 'confirmar debe ser verdadero o falso' }) confirmar?: boolean;
  @IsInt({ message: 'version debe ser un entero' }) @Min(0, { message: 'version no puede ser negativa' }) version!: number;
}

export class SolicitudJustificacion {
  @TextoLibre(255, { minimo: 3, multilinea: true }) motivo!: string;
}

/** ?asignacionId=&matriculaId=&fecha= (opcionales) */
export class FiltroAsistencias {
  @Opcional() @Identificador() asignacionId?: string;
  @Opcional() @Identificador() matriculaId?: string;
  @Opcional() @FechaCalendario() fecha?: string;
}

export class ParametroAsistencia {
  @Identificador() id!: string;
}
