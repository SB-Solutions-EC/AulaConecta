import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { generarWord } from './documento-word';
import { ServicioPlanificaciones } from './planificaciones.service';

// Exportación de la planificación aprobada (RF-15, T1216-M). El PDF sale del mismo Word, convertido por el
// servicio interno Gotenberg (T1216-A).

export const MIME = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
} as const;

export type Formato = keyof typeof MIME;

const TIEMPO_CONVERSION_MS = 30_000;

@Injectable()
export class ServicioExportacionPlanificacion {
  constructor(
    private readonly planificaciones: ServicioPlanificaciones,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async exportar(id: string, formato: Formato, usuario: UsuarioToken): Promise<{ nombreArchivo: string; contenido: Buffer }> {
    // Mismo acceso que la consulta: el docente titular y el vicerrectorado; para los demás, 404
    const plan = await this.planificaciones.obtener(id, usuario);
    if (plan.estado !== 'APROBADA') {
      throw new ExcepcionApi(409, 'NO_APROBADA', 'Solo se exportan planificaciones aprobadas por el vicerrectorado.');
    }
    const { docente, materia, curso } = await this.prisma.asignacion.findUniqueOrThrow({
      where: { id: plan.asignacionId },
      select: {
        docente: { select: { nombres: true, apellidos: true } },
        materia: { select: { codigo: true, nombre: true, area: true } },
        curso: { select: { nivel: true, paralelo: true, anioLectivo: { select: { nombre: true } } } },
      },
    });
    const word = await generarWord({
      anioLectivo: curso.anioLectivo.nombre,
      docente: `${docente.nombres} ${docente.apellidos}`,
      area: materia.area ?? '',
      asignatura: materia.nombre,
      curso: curso.nivel,
      paralelo: curso.paralelo,
      unidad: plan.unidad,
      titulo: plan.titulo,
      informativos: plan.datosInformativos,
      semanas: plan.semanas,
      aprobadaEn: plan.revisadaEn?.slice(0, 10) ?? null,
    });
    const base = `PUD-${plan.unidad}-${materia.codigo}-${curso.nivel}-${curso.paralelo}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9-]+/g, '-')
      .slice(0, 80);
    return { nombreArchivo: `${base}.${formato}`, contenido: formato === 'pdf' ? await this.aPdf(word) : word };
  }

  private async aPdf(word: Buffer): Promise<Buffer> {
    const formulario = new FormData();
    formulario.append('files', new Blob([new Uint8Array(word)], { type: MIME.docx }), 'planificacion.docx');
    try {
      const respuesta = await fetch(`${this.config.get<string>('gotenbergUrl')}/forms/libreoffice/convert`, {
        method: 'POST',
        body: formulario,
        signal: AbortSignal.timeout(TIEMPO_CONVERSION_MS),
      });
      if (!respuesta.ok) {
        throw new Error(`HTTP ${respuesta.status}`);
      }
      return Buffer.from(await respuesta.arrayBuffer());
    } catch (error) {
      Logger.error(`No se pudo convertir a PDF: ${(error as Error).message}`, undefined, 'ExportacionPlanificacion');
      throw new ExcepcionApi(503, 'SERVICIO_NO_DISPONIBLE', 'No se pudo generar el PDF en este momento. Descarga el Word o intenta más tarde.');
    }
  }
}
