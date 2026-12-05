import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { Matricula, ServicioMatriculas } from './matriculas.service';
import { FiltroMatriculas, SolicitudMatricula } from './solicitudes.dto';

// Matrícula individual (RF-04). Matricular es del personal del colegio; leer depende del círculo del token.
@ApiTags('Matrícula y Nóminas')
@ApiBearerAuth()
@Controller('matriculas')
export class MatriculasController {
  constructor(private readonly servicio: ServicioMatriculas) {}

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
