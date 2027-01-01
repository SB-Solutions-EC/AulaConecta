import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsObject, IsOptional, Matches, Max, Min, ValidateNested, registerDecorator, type ValidationArguments } from 'class-validator';
import { esTextoLibreValido, FechaCalendario, Identificador, MAXIMO_ENTERO, Opcional, TextoLibre } from '../comun/validadores';

// Cuerpos de /planificaciones (RF-09 a RF-14) según openapi/ms-academico.yaml. Los datos informativos y el
// contenido de cada semana son objetos de texto libre: se guardan LITERALES (la PWA los muestra como texto).

export const ESTADOS_PLANIFICACION = ['BORRADOR', 'EN_REVISION', 'APROBADA', 'CON_OBSERVACIONES'] as const;
export type EstadoPlanificacion = (typeof ESTADOS_PLANIFICACION)[number];

const CLAVE = /^[A-Za-z][A-Za-z0-9_]{0,59}$/;
const MAX_CAMPOS = 40;
const MAX_TEXTO = 5000;
const MAX_BYTES = 64 * 1024;

/** Objeto plano de campos de texto (o números/booleanos), sin anidar: nada que pueda ejecutarse ni crecer sin límite. */
export function esDocumentoValido(valor: unknown): boolean {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    return false;
  }
  const entradas = Object.entries(valor);
  if (entradas.length > MAX_CAMPOS || JSON.stringify(valor).length > MAX_BYTES) {
    return false;
  }
  return entradas.every(([clave, v]) => {
    if (!CLAVE.test(clave)) return false;
    if (v === null || typeof v === 'number' || typeof v === 'boolean') return typeof v !== 'number' || Number.isFinite(v);
    return typeof v === 'string' && v.length <= MAX_TEXTO && esTextoLibreValido(v, true);
  });
}

function DocumentoTexto(): PropertyDecorator {
  return (objetivo: object, propiedad: string | symbol) =>
    registerDecorator({
      name: 'documentoTexto',
      target: objetivo.constructor,
      propertyName: String(propiedad),
      options: {
        message: (args: ValidationArguments) =>
          `${args.property} debe ser un objeto de campos de texto (máximo ${MAX_CAMPOS} campos de ${MAX_TEXTO} caracteres, sin caracteres de control)`,
      },
      validator: { validate: esDocumentoValido },
    });
}

export class SolicitudPlanificacion {
  @Opcional() @Identificador() id?: string;
  @Identificador() asignacionId!: string;
  @IsInt({ message: 'unidad debe ser un entero' }) @Min(1, { message: 'unidad empieza en 1' }) @Max(20, { message: 'unidad no puede pasar de 20' }) unidad!: number;
  @TextoLibre(150, { minimo: 3 }) titulo!: string;
  @DocumentoTexto() datosInformativos!: Record<string, unknown>;
}

export class SemanaSolicitud {
  // El servidor asigna los id de las semanas; lo que mande la PWA se ignora
  @IsOptional() id?: unknown;
  @IsInt({ message: 'numero de semana debe ser un entero' }) @Min(1) @Max(20) numero!: number;
  @FechaCalendario() inicio!: string;
  @FechaCalendario() fin!: string;
  @DocumentoTexto() contenido!: Record<string, unknown>;
  // La PWA reenvía lo que recibió; estos campos se ignoran
  @IsOptional() planificacionId?: unknown;
  @IsOptional() version?: unknown;
}

export class SolicitudActualizarPlanificacion {
  @TextoLibre(150, { minimo: 3 }) titulo!: string;
  @DocumentoTexto() datosInformativos!: Record<string, unknown>;
  @IsOptional()
  @IsArray({ message: 'semanas debe ser una lista' })
  @ArrayMaxSize(20, { message: 'una unidad tiene como máximo 20 semanas' })
  @IsObject({ each: true, message: 'cada semana debe ser un objeto' })
  @ValidateNested({ each: true })
  @Type(() => SemanaSolicitud)
  semanas?: SemanaSolicitud[];
  @IsInt({ message: 'version debe ser un entero' }) @Min(0) @Max(MAXIMO_ENTERO, { message: 'version es demasiado grande' }) version!: number;
}

export class SolicitudEstadoPlanificacion {
  @IsIn(ESTADOS_PLANIFICACION, { message: 'estado no válido' }) estado!: EstadoPlanificacion;
  @IsInt({ message: 'version debe ser un entero' }) @Min(0) @Max(MAXIMO_ENTERO, { message: 'version es demasiado grande' }) version!: number;
}

export class SolicitudObservacion {
  @Opcional() @Identificador() id?: string;
  /** Campo observado: "titulo", "datosInformativos.objetivoAprendizaje", "semana_2.conceptualizacion"… */
  @Matches(/^[A-Za-z][A-Za-z0-9_.]{0,79}$/, { message: 'campo no válido' }) campo!: string;
  @TextoLibre(1000, { multilinea: true }) texto!: string;
}

export class FiltroPlanificaciones {
  @Opcional() @Identificador() asignacionId?: string;
  @IsOptional() @IsIn(ESTADOS_PLANIFICACION, { message: 'estado no válido' }) estado?: EstadoPlanificacion;
}

export class FiltroExportacionPlanificacion {
  @IsIn(['docx', 'pdf'], { message: 'formato debe ser docx o pdf' }) formato!: 'docx' | 'pdf';
}

export class ParametroPlanificacion {
  @Identificador() id!: string;
}
