import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { Asistencia, ServicioAsistencias } from './asistencias.service';
import { FiltroAsistencias, ParametroAsistencia, SolicitudAsistencia, SolicitudJustificacion } from './solicitudes.dto';

// Asistencia y justificación (RF-21, CU-19). La secretaría recibe 403: la matriz de permisos está en el servicio.
@ApiTags('Calificaciones y Tareas')
@ApiBearerAuth()
@Controller('asistencias')
export class AsistenciasController {
  constructor(private readonly servicio: ServicioAsistencias) {}

  @Get()
  @Roles('ADMIN', 'DOCENTE', 'ESTUDIANTE', 'REPRESENTANTE')
  listar(@Query() filtro: FiltroAsistencias, @UsuarioActual() usuario: UsuarioToken): Promise<Asistencia[]> {
    return this.servicio.listar(filtro, usuario);
  }

  @Put()
  @Roles('DOCENTE')
  guardar(@Body() solicitud: SolicitudAsistencia, @UsuarioActual() usuario: UsuarioToken): Promise<Asistencia> {
    return this.servicio.guardar(solicitud, usuario);
  }

  @Post(':id/justificacion')
  @HttpCode(200)
  @Roles('ESTUDIANTE')
  solicitarJustificacion(
    @Param() { id }: ParametroAsistencia,
    @Body() { motivo }: SolicitudJustificacion,
    @UsuarioActual() usuario: UsuarioToken,
  ): Promise<Asistencia> {
    return this.servicio.solicitarJustificacion(id, motivo, usuario);
  }
}
