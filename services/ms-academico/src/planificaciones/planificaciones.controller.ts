import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { Observacion, Planificacion, ServicioPlanificaciones } from './planificaciones.service';
import {
  FiltroPlanificaciones,
  ParametroPlanificacion,
  SolicitudActualizarPlanificacion,
  SolicitudEstadoPlanificacion,
  SolicitudObservacion,
  SolicitudPlanificacion,
} from './solicitudes.dto';

// Planificación curricular ERCA (RF-09 a RF-14): la elabora el docente y la revisa el vicerrectorado (ADMIN).
@ApiTags('Planificación Curricular')
@ApiBearerAuth()
@Controller('planificaciones')
export class PlanificacionesController {
  constructor(private readonly servicio: ServicioPlanificaciones) {}

  @Get()
  @Roles('ADMIN', 'DOCENTE')
  listar(@Query() filtro: FiltroPlanificaciones, @UsuarioActual() usuario: UsuarioToken): Promise<Planificacion[]> {
    return this.servicio.listar(filtro, usuario);
  }

  @Post()
  @Roles('DOCENTE')
  crear(@Body() solicitud: SolicitudPlanificacion, @UsuarioActual() usuario: UsuarioToken): Promise<Planificacion> {
    return this.servicio.crear(solicitud, usuario);
  }

  @Get(':id')
  @Roles('ADMIN', 'DOCENTE')
  obtener(@Param() { id }: ParametroPlanificacion, @UsuarioActual() usuario: UsuarioToken): Promise<Planificacion> {
    return this.servicio.obtener(id, usuario);
  }

  @Put(':id')
  @Roles('DOCENTE')
  actualizar(@Param() { id }: ParametroPlanificacion, @Body() solicitud: SolicitudActualizarPlanificacion, @UsuarioActual() usuario: UsuarioToken): Promise<Planificacion> {
    return this.servicio.actualizar(id, solicitud, usuario);
  }

  @Post(':id/estado')
  @HttpCode(200)
  @Roles('ADMIN', 'DOCENTE')
  cambiarEstado(@Param() { id }: ParametroPlanificacion, @Body() solicitud: SolicitudEstadoPlanificacion, @UsuarioActual() usuario: UsuarioToken): Promise<Planificacion> {
    return this.servicio.cambiarEstado(id, solicitud, usuario);
  }

  @Post(':id/observaciones')
  @Roles('ADMIN')
  observar(@Param() { id }: ParametroPlanificacion, @Body() solicitud: SolicitudObservacion, @UsuarioActual() usuario: UsuarioToken): Promise<Observacion> {
    return this.servicio.observar(id, solicitud, usuario);
  }
}
