import { Body, Controller, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../autenticacion/guardia-jwt';
import { Representacion, ServicioRepresentaciones } from './representaciones.service';
import { SolicitudRepresentacion } from './solicitudes.dto';

// Vínculo representante–estudiante (RF-29). Lo registra solo el personal del colegio (RNF-04).
@ApiTags('Matrícula y Nóminas')
@ApiBearerAuth()
@Controller('representaciones')
export class RepresentacionesController {
  constructor(private readonly servicio: ServicioRepresentaciones) {}

  @Post()
  @Roles('ADMIN', 'SECRETARIA')
  crear(@Body() solicitud: SolicitudRepresentacion): Promise<Representacion> {
    return this.servicio.crear(solicitud);
  }
}
