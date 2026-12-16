import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { Entrega, NotaTarea, ServicioEntregas, TareaDelEstudiante } from './entregas.service';
import { ParametroTarea, SolicitudEntrega } from './solicitudes.dto';

// Nota y retroalimentación de las tareas (RF-20, T1120-M): califica el docente; consultan el estudiante y
// su representante.
@ApiTags('Calificaciones y Tareas')
@ApiBearerAuth()
@Controller()
export class EntregasController {
  constructor(private readonly servicio: ServicioEntregas) {}

  @Put('tareas/:id/entregas')
  @Roles('DOCENTE')
  calificar(@Param() { id }: ParametroTarea, @Body() solicitud: SolicitudEntrega, @UsuarioActual() usuario: UsuarioToken): Promise<Entrega> {
    return this.servicio.calificar(id, solicitud, usuario);
  }

  @Get('tareas/:id/entregas')
  @Roles('DOCENTE', 'ESTUDIANTE', 'REPRESENTANTE')
  listar(@Param() { id }: ParametroTarea, @UsuarioActual() usuario: UsuarioToken): Promise<Entrega[]> {
    return this.servicio.listar(id, usuario);
  }

  /** Notas de tareas del estudiante o de los representados, la más reciente primero (avisos de nueva nota). */
  @Get('notas-tareas')
  @Roles('ESTUDIANTE', 'REPRESENTANTE')
  misNotas(@UsuarioActual() usuario: UsuarioToken): Promise<NotaTarea[]> {
    return this.servicio.misNotas(usuario);
  }

  /** Actividades de los cursos del estudiante o de sus representados, con la nota de cada uno si ya la tiene. */
  @Get('mis-tareas')
  @Roles('ESTUDIANTE', 'REPRESENTANTE')
  misTareas(@UsuarioActual() usuario: UsuarioToken): Promise<TareaDelEstudiante[]> {
    return this.servicio.misTareas(usuario);
  }
}
