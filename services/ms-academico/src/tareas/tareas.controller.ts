import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { FiltroTareas, SolicitudTarea } from './solicitudes.dto';
import { ServicioTareas, Tarea } from './tareas.service';

// Tareas, pruebas y proyectos (RF-19). Crear es del docente de la asignación; el calendario lo ven
// además los estudiantes y representantes del curso.
@ApiTags('Calificaciones y Tareas')
@ApiBearerAuth()
@Controller('tareas')
export class TareasController {
  constructor(private readonly servicio: ServicioTareas) {}

  @Post()
  @Roles('DOCENTE')
  crear(@Body() solicitud: SolicitudTarea, @UsuarioActual() usuario: UsuarioToken): Promise<Tarea> {
    return this.servicio.crear(solicitud, usuario);
  }

  @Get()
  @Roles('DOCENTE', 'ESTUDIANTE', 'REPRESENTANTE')
  listar(@Query() filtro: FiltroTareas, @UsuarioActual() usuario: UsuarioToken): Promise<Tarea[]> {
    return this.servicio.listar(filtro, usuario);
  }
}
