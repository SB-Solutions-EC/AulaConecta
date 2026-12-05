import { Body, Controller, Get, HttpCode, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { ArchivoExcelInterceptor, ArchivoExcelPipe } from '../importacion/archivo-excel';
import { LibroValidado } from '../importacion/libro-excel';
import { ResultadoImportacion, ServicioImportacionNomina } from './importacion.service';
import { Matricula, ServicioMatriculas } from './matriculas.service';
import { FiltroMatriculas, SolicitudImportacion, SolicitudMatricula } from './solicitudes.dto';

// Matrícula individual (RF-04). Matricular es del personal del colegio; leer depende del círculo del token.
@ApiTags('Matrícula y Nóminas')
@ApiBearerAuth()
@Controller('matriculas')
export class MatriculasController {
  constructor(
    private readonly servicio: ServicioMatriculas,
    private readonly importacion: ServicioImportacionNomina,
  ) {}

  /** Nómina desde Excel (T1112-M). Los controles de carga (T1112-A) corren antes de leer el archivo. */
  @Post('importar')
  @Roles('ADMIN', 'SECRETARIA')
  @HttpCode(200)
  @UseInterceptors(ArchivoExcelInterceptor)
  importar(@UploadedFile(ArchivoExcelPipe) libro: LibroValidado, @Body() solicitud: SolicitudImportacion): Promise<ResultadoImportacion> {
    return this.importacion.importar(libro, solicitud.cursoId);
  }

  @Get()
  @Roles('ADMIN', 'SECRETARIA', 'ESTUDIANTE', 'REPRESENTANTE')
  listar(@Query() filtro: FiltroMatriculas, @UsuarioActual() usuario: UsuarioToken): Promise<Matricula[]> {
    return this.servicio.listar(filtro, usuario);
  }

  @Post()
  @Roles('ADMIN', 'SECRETARIA')
  crear(@Body() solicitud: SolicitudMatricula): Promise<Matricula> {
    return this.servicio.crear(solicitud);
  }
}
