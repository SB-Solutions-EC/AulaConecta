import { Body, Controller, Get, HttpCode, Injectable, PipeTransform, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { Calificacion, ServicioCalificaciones } from './calificaciones.service';
import { FiltroCalificaciones, SolicitudCalificacion, SolicitudImportacionCalificaciones } from './solicitudes.dto';
import { ArchivoExcelInterceptor } from '../importacion/archivo-excel';
import { ArchivoSubido, LibroValidado, validarLibroExcel } from '../importacion/libro-excel';
import { REGLAS_LIBRO_CALIFICACIONES } from './libro-calificaciones';
import { ResultadoImportacionCalificaciones, ServicioImportacionCalificaciones } from './importacion.service';

// El libro oficial trae una hoja por curso (12 en 2025-2026) y sus promedios son fórmulas: solo se lee el
// valor que Excel dejó calculado, nunca se evalúa ni se guarda una fórmula.
@Injectable()
class LibroCalificacionesPipe implements PipeTransform<ArchivoSubido | undefined, LibroValidado> {
  transform(archivo: ArchivoSubido | undefined): LibroValidado {
    return validarLibroExcel(archivo, REGLAS_LIBRO_CALIFICACIONES);
  }
}

// Libreta de calificaciones (RF-17, RF-18, RF-28). La secretaría no ve notas: recibe 403.
@ApiTags('Calificaciones y Tareas')
@ApiBearerAuth()
@Controller('calificaciones')
export class CalificacionesController {
  constructor(
    private readonly servicio: ServicioCalificaciones,
    private readonly importacion: ServicioImportacionCalificaciones,
  ) {}

  @Get()
  @Roles('ADMIN', 'DOCENTE', 'ESTUDIANTE', 'REPRESENTANTE')
  listar(@Query() filtro: FiltroCalificaciones, @UsuarioActual() usuario: UsuarioToken): Promise<Calificacion[]> {
    return this.servicio.listar(filtro, usuario);
  }

  @Put()
  @Roles('DOCENTE')
  guardar(@Body() solicitud: SolicitudCalificacion, @UsuarioActual() usuario: UsuarioToken): Promise<Calificacion> {
    return this.servicio.guardar(solicitud, usuario);
  }

  @Post('importar')
  @Roles('DOCENTE')
  @HttpCode(200)
  @UseInterceptors(ArchivoExcelInterceptor)
  importar(
    @UploadedFile(LibroCalificacionesPipe) libro: LibroValidado,
    @Body() solicitud: SolicitudImportacionCalificaciones,
    @UsuarioActual() usuario: UsuarioToken,
  ): Promise<ResultadoImportacionCalificaciones> {
    return this.importacion.importar(libro, solicitud, usuario);
  }
}
