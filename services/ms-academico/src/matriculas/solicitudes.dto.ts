import { Identificador, Opcional, TextoSeguro } from '../comun/validadores';

// Cuerpos y filtros de /matriculas y /representaciones (RF-04, RF-29, T1111-M) según openapi/ms-academico.yaml.

export class SolicitudMatricula {
  @Opcional() @Identificador() id?: string;
  @Identificador() estudianteId!: string;
  @Identificador() cursoId!: string;
}

/** Campos del multipart de POST /matriculas/importar; el archivo llega aparte, ya validado (T1112-A). */
export class SolicitudImportacion {
  @Identificador() cursoId!: string;
}

/** ?cursoId=&estudianteId= (opcionales). */
export class FiltroMatriculas {
  @Opcional() @Identificador() cursoId?: string;
  @Opcional() @Identificador() estudianteId?: string;
}

export class SolicitudRepresentacion {
  @Opcional() @Identificador() id?: string;
  @Identificador() estudianteId!: string;
  @Identificador() representanteId!: string;
  @TextoSeguro(40, 2) parentesco!: string;
}
