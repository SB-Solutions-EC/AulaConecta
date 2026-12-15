import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { Persona, PersonaCreada, ServicioPersonas } from './personas.service';
import { FiltroPersonas, ParametroPersona, SolicitudActualizarPersona, SolicitudPersona } from './solicitudes.dto';

// Docentes, estudiantes y representantes (RF-02, RF-04, RF-05). Registrar y corregir es del personal
// del colegio; dar de baja, del administrador. El docente no lista personas (las ve por sus asignaciones).
@ApiTags('Personas, Docentes y Asignaciones')
@ApiBearerAuth()
@Controller('personas')
export class PersonasController {
  constructor(private readonly servicio: ServicioPersonas) {}

  @Post()
  @Roles('ADMIN', 'SECRETARIA')
  crear(@Body() solicitud: SolicitudPersona): Promise<PersonaCreada> {
    return this.servicio.crear(solicitud);
  }

  @Get()
  @Roles('ADMIN', 'SECRETARIA', 'ESTUDIANTE', 'REPRESENTANTE')
  listar(@Query() filtro: FiltroPersonas, @UsuarioActual() usuario: UsuarioToken): Promise<Persona[]> {
    return this.servicio.listar(filtro, usuario);
  }

  @Get(':id')
  @Roles('ADMIN', 'SECRETARIA', 'ESTUDIANTE', 'REPRESENTANTE')
  obtener(@Param() { id }: ParametroPersona, @UsuarioActual() usuario: UsuarioToken): Promise<Persona> {
    return this.servicio.obtener(id, usuario);
  }

  @Patch(':id')
  @Roles('ADMIN', 'SECRETARIA')
  actualizar(@Param() { id }: ParametroPersona, @Body() solicitud: SolicitudActualizarPersona): Promise<Persona> {
    return this.servicio.actualizar(id, solicitud);
  }

  @Delete(':id')
  @Roles('ADMIN')
  @HttpCode(204)
  desactivar(@Param() { id }: ParametroPersona): Promise<void> {
    return this.servicio.desactivar(id);
  }
}
