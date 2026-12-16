import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Equals } from 'class-validator';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { Identificador } from '../comun/validadores';
import { ServicioPlanificaciones } from './planificaciones.service';

/** ?entidad=PLANIFICACION&entidadId= (por ahora solo el historial de planificaciones, T1215-M). */
class FiltroAuditoria {
  @Equals('PLANIFICACION', { message: 'entidad debe ser PLANIFICACION' }) entidad!: string;
  @Identificador() entidadId!: string;
}

@ApiTags('Planificación Curricular')
@ApiBearerAuth()
@Controller('auditoria')
export class AuditoriaController {
  constructor(private readonly servicio: ServicioPlanificaciones) {}

  @Get()
  @Roles('ADMIN', 'DOCENTE')
  listar(@Query() filtro: FiltroAuditoria, @UsuarioActual() usuario: UsuarioToken) {
    return this.servicio.historial(filtro.entidadId, usuario);
  }
}
