import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { Identificador, Opcional } from '../comun/validadores';
import { ServicioReportes } from './reportes.service';

class FiltroReporte {
  @Identificador() asignacionId!: string;
  // Llega como texto en la consulta: sin conversión implícita
  @Matches(/^[1-3]$/, { message: 'trimestre va de 1 a 3' }) trimestre!: string;
}

class FiltroTableroInstitucional {
  @Opcional() @Identificador() anioLectivoId?: string;
}

class FiltroMiTablero {
  @Opcional() @Identificador() estudianteId?: string;
}

@ApiTags('Reportes y Tableros')
@ApiBearerAuth()
@Controller('reportes')
export class ControladorReportes {
  constructor(private readonly reportes: ServicioReportes) {}

  @Get('estandares')
  @Roles('ADMIN', 'DOCENTE')
  estandares(@Query() { asignacionId, trimestre }: FiltroReporte, @UsuarioActual() usuario: UsuarioToken): Promise<object> {
    return this.reportes.estandares(asignacionId, Number(trimestre), usuario);
  }

  @Get('valoracion-logros')
  @Roles('ADMIN', 'DOCENTE')
  valoracionLogros(@Query() { asignacionId, trimestre }: FiltroReporte, @UsuarioActual() usuario: UsuarioToken): Promise<object> {
    return this.reportes.valoracionLogros(asignacionId, Number(trimestre), usuario);
  }

  @Get('tablero-institucional')
  @Roles('ADMIN')
  tableroInstitucional(@Query() { anioLectivoId }: FiltroTableroInstitucional): Promise<object> {
    return this.reportes.tableroInstitucional(anioLectivoId);
  }

  @Get('mi-tablero')
  @Roles('ESTUDIANTE', 'REPRESENTANTE')
  miTablero(@Query() { estudianteId }: FiltroMiTablero, @UsuarioActual() usuario: UsuarioToken): Promise<object> {
    return this.reportes.miTablero(usuario, estudianteId);
  }
}
