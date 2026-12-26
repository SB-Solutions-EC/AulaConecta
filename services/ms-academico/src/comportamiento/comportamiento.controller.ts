import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { Comportamiento, ServicioComportamiento } from './comportamiento.service';
import { FiltroComportamientos, SolicitudComportamiento } from './solicitudes.dto';

// Comportamiento de 9 indicadores (RF-22). Quién ve qué y quién registra está en el servicio.
@ApiTags('Calificaciones y Tareas')
@ApiBearerAuth()
@Controller('comportamientos')
export class ComportamientoController {
  constructor(private readonly servicio: ServicioComportamiento) {}

  @Get()
  @Roles('ADMIN', 'DOCENTE', 'ESTUDIANTE', 'REPRESENTANTE')
  listar(@Query() filtro: FiltroComportamientos, @UsuarioActual() usuario: UsuarioToken): Promise<Comportamiento[]> {
    return this.servicio.listar(filtro, usuario);
  }

  @Put()
  @Roles('DOCENTE')
  guardar(@Body() solicitud: SolicitudComportamiento, @UsuarioActual() usuario: UsuarioToken): Promise<Comportamiento> {
    return this.servicio.guardar(solicitud, usuario);
  }
}
