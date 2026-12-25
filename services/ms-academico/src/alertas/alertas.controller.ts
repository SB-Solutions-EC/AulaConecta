import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { AlertaAcademica, ServicioAlertas } from './alertas.service';

// Alertas de promedio bajo para mostrar al iniciar sesión (RF-28, RF-30). La secretaría no ve notas.
@ApiTags('Reportes y Tableros')
@ApiBearerAuth()
@Controller('alertas')
export class AlertasController {
  constructor(private readonly servicio: ServicioAlertas) {}

  @Get()
  @Roles('ADMIN', 'DOCENTE', 'ESTUDIANTE', 'REPRESENTANTE')
  listar(@UsuarioActual() usuario: UsuarioToken): Promise<AlertaAcademica[]> {
    return this.servicio.listar(usuario);
  }
}
