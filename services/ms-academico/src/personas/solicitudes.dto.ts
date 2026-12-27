import { Type } from 'class-transformer';
import { IsIn, IsInt, Max, Min } from 'class-validator';
import { Cedula, Identificador, MAXIMO_ENTERO, Opcional, TextoSeguro } from '../comun/validadores';

// Cuerpos y filtros de /personas (RF-02, RF-04, RF-05) según openapi/ms-academico.yaml y la
// implementación de referencia de la suite de privacidad (T1111-A).

export const TIPOS_PERSONA = ['DOCENTE', 'ESTUDIANTE', 'REPRESENTANTE'] as const;
export type TipoPersona = (typeof TIPOS_PERSONA)[number];
const MENSAJE_TIPO = 'tipo debe ser DOCENTE, ESTUDIANTE o REPRESENTANTE';

export class SolicitudPersona {
  @Opcional() @Identificador() id?: string;
  @IsIn(TIPOS_PERSONA, { message: MENSAJE_TIPO }) tipo!: TipoPersona;
  @TextoSeguro(80, 2) nombres!: string;
  @TextoSeguro(80, 2) apellidos!: string;
  /** Solo para detectar duplicados en el colegio: no viaja a ms-identidad (CR-02) ni vuelve en una respuesta. */
  @Cedula() cedula!: string;
  /** Área académica, solo para docentes. */
  @Opcional() @TextoSeguro(80, 2) area?: string;
}

/**
 * PATCH /personas/{id}: el personal corrige nombres, apellidos o el área del docente. La cédula y el tipo
 * no se cambian aquí (otra cédula es otra persona). version es la que se estaba editando: si otro la
 * cambió antes, 409.
 */
export class SolicitudActualizarPersona {
  @Opcional() @TextoSeguro(80, 2) nombres?: string;
  @Opcional() @TextoSeguro(80, 2) apellidos?: string;
  @Opcional() @TextoSeguro(80, 2) area?: string;
  @IsInt({ message: 'version debe ser un entero' })
  @Min(0, { message: 'version no puede ser negativa' })
  @Max(MAXIMO_ENTERO, { message: 'version es demasiado grande' })
  version!: number;
}

/** {id} de la ruta: un UUID; cualquier otra cosa es 400 antes de tocar la base. */
export class ParametroPersona {
  @Identificador() id!: string;
}

/** Tamaño máximo de una página de personas (también es el tamaño por defecto). */
export const LIMITE_LISTADO = 500;

/** ?tipo=&q=&desde=&limite= (opcionales; repetidos llegan como arreglo y se rechazan). */
export class FiltroPersonas {
  @Opcional() @IsIn(TIPOS_PERSONA, { message: MENSAJE_TIPO }) tipo?: TipoPersona;
  @Opcional() @TextoSeguro(60) q?: string;
  /** Posición desde la que se devuelve la página (0 por defecto). */
  @Opcional() @Type(() => Number) @IsInt({ message: 'desde debe ser un entero' }) @Min(0, { message: 'desde no puede ser negativo' }) @Max(MAXIMO_ENTERO, { message: 'desde es demasiado grande' }) desde?: number;
  /** Personas por página: de 1 a 500 (500 por defecto). */
  @Opcional()
  @Type(() => Number)
  @IsInt({ message: 'limite debe ser un entero' })
  @Min(1, { message: 'limite va de 1 a 500' })
  @Max(LIMITE_LISTADO, { message: 'limite va de 1 a 500' })
  limite?: number;
}
