import { Type } from 'class-transformer';
import { IsInt, IsObject, Max, Min } from 'class-validator';
import { Identificador, MAXIMO_ENTERO, Opcional } from '../comun/validadores';

// Comportamiento (RF-22) según openapi/ms-academico.yaml: nueve indicadores y trimestre de 1 a 3.
// Las claves y escalas exactas se validan en el servicio con packages/calculo-notas.

export class SolicitudComportamiento {
  @Opcional() @Identificador() id?: string;
  @Identificador() matriculaId!: string;
  // Sin @Type: en el cuerpo JSON cada campo debe llegar con su tipo (true o "1" no son un trimestre)
  @IsInt({ message: 'trimestre debe ser un entero' })
  @Min(1, { message: 'trimestre debe ser 1, 2 o 3' })
  @Max(3, { message: 'trimestre debe ser 1, 2 o 3' })
  trimestre!: number;
  @IsObject({ message: 'indicadores debe ser un objeto' })
  indicadores!: Record<string, unknown>;
  @IsInt({ message: 'version debe ser un entero' })
  @Min(0, { message: 'version no puede ser negativa' })
  @Max(MAXIMO_ENTERO, { message: 'version es demasiado grande' })
  version!: number;
}

/** ?matriculaId=&trimestre= (opcionales) */
export class FiltroComportamientos {
  @Opcional() @Identificador() matriculaId?: string;
  @Opcional()
  @Type(() => Number)
  @IsInt({ message: 'trimestre debe ser un entero' })
  @Min(1, { message: 'trimestre debe ser 1, 2 o 3' })
  @Max(3, { message: 'trimestre debe ser 1, 2 o 3' })
  trimestre?: number;
}
