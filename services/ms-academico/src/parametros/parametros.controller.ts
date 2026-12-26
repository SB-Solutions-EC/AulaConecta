import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { Parametro, ServicioParametros } from './parametros.service';
import { SolicitudParametro } from './solicitudes.dto';

// Parámetros configurables (RNF-10). Leer lo puede cualquier sesión iniciada; cambiarlo, solo el administrador.
@ApiTags('Parámetros y Auditoría')
@ApiBearerAuth()
@Controller('parametros')
export class ParametrosController {
  constructor(private readonly servicio: ServicioParametros) {}

  @Get()
  listar(): Promise<Parametro[]> {
    return this.servicio.listar();
  }

  @Put()
  @Roles('ADMIN')
  actualizar(@Body() solicitud: SolicitudParametro, @UsuarioActual() usuario: UsuarioToken): Promise<Parametro> {
    return this.servicio.actualizar(solicitud, usuario);
  }
}
