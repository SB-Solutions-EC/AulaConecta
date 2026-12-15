import { Controller, Get, Module, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { Matches } from 'class-validator';
import { Roles, UsuarioActual } from '../../../src/autenticacion/guardia-jwt';
import { UsuarioToken } from '../../../src/autenticacion/verificador-jwt';
import { ExcepcionApi } from '../../../src/comun/excepcion-api';
import { Identificador } from '../../../src/comun/validadores';
import { crearLibroSeguro, MIME_XLSX, nombreArchivoSeguro } from '../../../src/exportacion/libro-seguro';
import { AlmacenCalificacionesReferencia, ModuloCalificacionesReferencia } from './modulo-calificaciones-referencia';
import { AlmacenReferencia, ModuloMatriculaReferencia } from './modulo-matricula-referencia';

// Implementación de referencia de la exportación de notas a Excel (RF-26) que cumple la suite de exportación segura
// (T1203-A). No forma parte del servicio; muestra cómo:
//  - dejar exportar solo al administrador y al docente de la asignación (403 idéntico para una ajena o inventada);
//  - armar el libro con src/exportacion (texto en línea, sin fórmulas; lo que parece fórmula queda como texto literal);
//  - marcar las filas sin nota final como INCOMPLETA (excepción de RF-26), sin la cédula (I-06);
//  - responder con un nombre de archivo seguro y sin guardar el archivo en cachés (Cache-Control: no-store).

const denegado = (): ExcepcionApi => new ExcepcionApi(403, 'ACCESO_DENEGADO', 'No tienes permiso para esta acción.');

class FiltroExportacion {
  @Identificador() asignacionId: string;
  @Matches(/^[1-3]$/, { message: 'trimestre va de 1 a 3' }) trimestre: string;
}

@Controller('calificaciones')
class ControladorExportacionReferencia {
  constructor(
    private readonly almacen: AlmacenReferencia,
    private readonly notas: AlmacenCalificacionesReferencia,
  ) {}

  @Get('exportar')
  @Roles('ADMIN', 'DOCENTE')
  exportar(@UsuarioActual() usuario: UsuarioToken, @Query() { asignacionId, trimestre }: FiltroExportacion, @Res({ passthrough: true }) respuesta: Response): StreamableFile {
    const asignacion = this.almacen.asignaciones.get(asignacionId);
    const propios = usuario.roles.includes('DOCENTE') ? new Set(this.almacen.personasDe(usuario.id, 'DOCENTE').map((p) => p.id)) : new Set<string>();
    if (!asignacion || !(usuario.roles.includes('ADMIN') || propios.has(asignacion.docenteId))) {
      throw denegado();
    }
    const notas = new Map(
      this.notas
        .vigentes()
        .filter((c) => c.asignacionId === asignacionId && c.trimestre === Number(trimestre))
        .map((c) => [c.matriculaId, c.notaFinal]),
    );
    const filas = this.almacen.matriculas
      .filter((m) => m.cursoId === asignacion.cursoId)
      .map((m, i) => {
        const persona = this.almacen.personas.get(m.estudianteId);
        const nota = notas.get(m.id);
        return [i + 1, persona ? `${persona.apellidos} ${persona.nombres}` : '', nota ?? null, nota === undefined ? 'INCOMPLETA' : null];
      });
    const libro = crearLibroSeguro(`Notas T${trimestre}`, [['N.º', 'Estudiante', 'Nota final', 'Observación'], ...filas]);

    respuesta.set({
      'Content-Type': MIME_XLSX,
      'Content-Disposition': `attachment; filename="${nombreArchivoSeguro(`notas-${asignacion.id.slice(0, 8)}-T${trimestre}`)}"`,
      // Notas de menores: que no queden en cachés intermedias ni del navegador
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(libro);
  }
}

@Module({
  imports: [ModuloMatriculaReferencia, ModuloCalificacionesReferencia],
  controllers: [ControladorExportacionReferencia],
})
export class ModuloExportacionReferencia {}
