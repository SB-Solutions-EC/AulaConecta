import { IsInt, IsObject, IsString, Length, Min } from 'class-validator';

// Parámetros (RNF-10) según openapi/ms-academico.yaml. El valor se valida en el servicio con packages/calculo-notas.

export class SolicitudParametro {
  @IsString({ message: 'clave debe ser texto' })
  @Length(1, 100, { message: 'clave va de 1 a 100 caracteres' })
  clave!: string;

  @IsObject({ message: 'valor debe ser un objeto' })
  valor!: Record<string, unknown>;

  @IsInt({ message: 'version debe ser un entero' })
  @Min(0, { message: 'version no puede ser negativa' })
  version!: number;
}
