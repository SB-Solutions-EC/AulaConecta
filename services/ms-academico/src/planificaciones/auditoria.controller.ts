import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { ServicioAuditoriaAcademica } from '../auditoria/auditoria-academica.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { Identificador, Opcional } from '../comun/validadores';
import { ServicioPlanificaciones } from './planificaciones.service';

/** ?entidad=PLANIFICACION&entidadId= | CALIFICACION[&entidadId=] | PERIODO&entidadId= (RF-14, RNF-09) */
class FiltroAuditoria {
  @IsIn(['PLANIFICACION', 'CALIFICACION', 'PERIODO'], { message: 'entidad debe ser PLANIFICACION, CALIFICACION o PERIODO' }) entidad!: string;
  @Opcional() @Identificador() entidadId?: string;
}

@ApiTags('Planificación Curricular')
@ApiBearerAuth()
@Controller('auditoria')
export class AuditoriaController {
  constructor(
    private readonly servicio: ServicioPlanificaciones,
    private readonly auditoria: ServicioAuditoriaAcademica,
  ) {}

  @Get()
  @Roles('ADMIN', 'DOCENTE')
  listar(@Query() filtro: FiltroAuditoria, @UsuarioActual() usuario: UsuarioToken) {
    if (filtro.entidad === 'CALIFICACION') {
      return this.auditoria.historialCalificacion(filtro.entidadId, usuario);
    }
    if (filtro.entidad === 'PERIODO') {
      if (!filtro.entidadId) {
        throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'entidadId es obligatorio para PERIODO.');
      }
      return this.auditoria.historialPeriodo(filtro.entidadId, usuario);
    }
    if (!filtro.entidadId) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'entidadId es obligatorio para PLANIFICACION.');
    }
    return this.servicio.historial(filtro.entidadId, usuario);
  }
}
