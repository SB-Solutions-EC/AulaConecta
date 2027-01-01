import { Controller, Get, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import type { Response } from 'express';
import { Roles, UsuarioActual } from '../autenticacion/guardia-jwt';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { Identificador } from '../comun/validadores';
import { MIME_XLSX } from './libro-seguro';
import { ServicioExportacion } from './exportacion.service';

export class FiltroExportacion {
  @Identificador() asignacionId!: string;
  @Matches(/^[1-3]$/, { message: 'trimestre va de 1 a 3' })
  trimestre!: string;
}

// Exportación de notas a Excel (RF-26, T1203-M). La secretaría no ve notas: recibe 403.
@ApiTags('Calificaciones y Tareas')
@ApiBearerAuth()
@Controller('calificaciones')
export class ExportacionController {
  constructor(private readonly servicio: ServicioExportacion) {}

  @Get('exportar')
  @Roles('ADMIN', 'DOCENTE')
  async exportar(
    @Query() { asignacionId, trimestre }: FiltroExportacion,
    @UsuarioActual() usuario: UsuarioToken,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<StreamableFile> {
    const { nombreArchivo, libro } = await this.servicio.notas(asignacionId, Number(trimestre), usuario);
    respuesta.set({
      'Content-Type': MIME_XLSX,
      'Content-Disposition': `attachment; filename="${nombreArchivo}"`,
      // Notas de menores: que no queden en cachés intermedias ni del navegador
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(libro);
  }
}
