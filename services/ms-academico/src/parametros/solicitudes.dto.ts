import { IsInt, IsObject, Min } from 'class-validator';
import { TextoLibre } from '../comun/validadores';

// Parámetros (RNF-10) según openapi/ms-academico.yaml. El valor se valida en el servicio con packages/calculo-notas.

export class SolicitudParametro {
  // Rechaza caracteres de control: un NUL llegaba a PostgreSQL y respondía 500
  @TextoLibre(100)
  clave!: string;

  @IsObject({ message: 'valor debe ser un objeto' })
  valor!: Record<string, unknown>;

  @IsInt({ message: 'version debe ser un entero' })
  @Min(0, { message: 'version no puede ser negativa' })
  version!: number;
}
