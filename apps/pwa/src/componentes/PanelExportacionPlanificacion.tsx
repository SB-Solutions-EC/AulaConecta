import { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileCheck2,
  FileDown,
  FileText,
  Lock,
  XCircle,
} from 'lucide-react';
import type {
  FormatoExportacionPlanificacion,
  Planificacion,
  SemanaPlanificacion,
} from '../api/planificacionesApi';
import { contarFasesErcaCompletas } from './TablaSemanasErca';

export interface CriterioFormatoOficial {
  id:
    | 'encabezado_institucional'
    | 'elementos_curriculares'
    | 'matriz_semanal_erca'
    | 'estado_aprobado'
    | 'bloque_firmas';
  etiqueta: string;
  cumplido: boolean;
  detalle: string;
}

export interface ResultadoVerificacionFormato {
  criterios: CriterioFormatoOficial[];
  cumplidos: number;
  total: number;
  aptoParaExportar: boolean;
}

export interface PropiedadesPanelExportacionPlanificacion {
  planificacion: Planificacion;
  semanas: ReadonlyArray<SemanaPlanificacion>;
  exportando?: boolean;
  alExportar: (formato: FormatoExportacionPlanificacion) => Promise<void>;
}

/**
 * Verifica que la planificación cumpla con los 5 criterios estructurales del formato ministerial oficial (RF-15).
 */
export function verificarFormatoPlantillaOficial(
  plan: Planificacion,
  semanas: ReadonlyArray<SemanaPlanificacion>,
): ResultadoVerificacionFormato {
  const info = plan.datosInformativos;
  const encabezadoOk = Boolean(
    plan.titulo.trim() &&
      plan.unidad >= 1 &&
      info.cursoNombre &&
      info.materiaNombre &&
      info.fechaInicio &&
      info.fechaFin,
  );
  const elementosOk = Boolean(
    info.objetivoAprendizaje?.trim() &&
      info.ejesTransversales?.trim() &&
      info.estandarAprendizaje?.trim() &&
      info.adaptacionesDua?.trim(),
  );
  const matrizOk =
    semanas.length > 0 &&
    semanas.some(
      (s) =>
        contarFasesErcaCompletas(s) === 4 &&
        Boolean(s.contenido.destrezas?.trim()) &&
        Boolean(s.contenido.recursos?.trim()) &&
        Boolean(s.contenido.indicadoresEvaluacion?.trim()),
    );
  const aprobadaOk = plan.estado === 'APROBADA';
  const firmasOk = aprobadaOk && Boolean(info.docenteNombre?.trim());

  const criterios: CriterioFormatoOficial[] = [
    {
      id: 'encabezado_institucional',
      etiqueta: 'Encabezado institucional y datos informativos',
      cumplido: encabezadoOk,
      detalle: encabezadoOk
        ? `${info.cursoNombre} · ${info.materiaNombre} · Unidad ${plan.unidad}`
        : 'Falta curso, materia, unidad, título o rango de fechas.',
    },
    {
      id: 'elementos_curriculares',
      etiqueta: 'Elementos curriculares y adaptaciones DUA',
      cumplido: elementosOk,
      detalle: elementosOk
        ? 'Objetivo, ejes transversales, estándar y DUA completos.'
        : 'Completa objetivo, ejes, estándar ministerial y DUA.',
    },
    {
      id: 'matriz_semanal_erca',
      etiqueta: 'Matriz semanal ERCA completa (4 fases + indicadores)',
      cumplido: matrizOk,
      detalle: matrizOk
        ? `${semanas.length} semana(s) conformes con el ciclo ERCA.`
        : 'Incluye al menos una semana con 4/4 fases ERCA, destrezas, recursos e indicadores.',
    },
    {
      id: 'estado_aprobado',
      etiqueta: 'Planificación aprobada por Vicerrectorado',
      cumplido: aprobadaOk,
      detalle: aprobadaOk
        ? 'Estado oficial APROBADA habilitado para documento final.'
        : `Estado actual: ${plan.estado}. Debe aprobarse antes de exportar.`,
    },
    {
      id: 'bloque_firmas',
      etiqueta: 'Bloque oficial de firmas (Docente / Vicerrectorado)',
      cumplido: firmasOk,
      detalle: firmasOk
        ? `Firmas preparadas para ${info.docenteNombre} y Vicerrectorado.`
        : 'Se habilita automáticamente al aprobar la planificación.',
    },
  ];

  const cumplidos = criterios.filter((c) => c.cumplido).length;
  return {
    criterios,
    cumplidos,
    total: criterios.length,
    aptoParaExportar: aprobadaOk,
  };
}

/**
 * Panel de exportación oficial a Word (.docx) y PDF (Gotenberg) con lista de verificación y vista previa (RF-15).
 */
export function PanelExportacionPlanificacion({
  planificacion,
  semanas,
  exportando = false,
  alExportar,
}: Readonly<PropiedadesPanelExportacionPlanificacion>) {
  const [mostrarPreviaOficial, setMostrarPreviaOficial] =
    useState<boolean>(false);
  const verificacion = verificarFormatoPlantillaOficial(planificacion, semanas);

  return (
    <section
      data-testid="panel-exportacion-planificacion"
      aria-label="Exportación oficial y verificación de formato"
      className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <FileCheck2
            className="w-5 h-5 text-accent-dark shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <h3 className="font-display text-lg font-bold text-primary">
              Exportación oficial (.docx / .pdf) y verificación de formato (RF-15)
            </h3>
            <p className="text-xs text-slate-500">
              Comprueba la conformidad contra la plantilla ministerial antes de
              descargar el documento en Word o PDF (conversión interna vía
              Gotenberg).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="btn-toggle-vista-previa-oficial"
            onClick={() => setMostrarPreviaOficial((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface hover:bg-slate-200/70 border border-slate-200 text-xs font-semibold text-primary cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            {mostrarPreviaOficial
              ? 'Ocultar vista previa oficial'
              : 'Vista previa de plantilla'}
          </button>

          <button
            type="button"
            disabled={!verificacion.aptoParaExportar || exportando}
            data-testid="btn-exportar-plan-docx"
            onClick={() => {
              alExportar('docx').catch(() => undefined);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark disabled:opacity-50 text-white text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            Exportar Word (.docx)
          </button>

          <button
            type="button"
            disabled={!verificacion.aptoParaExportar || exportando}
            data-testid="btn-exportar-plan-pdf"
            onClick={() => {
              alExportar('pdf').catch(() => undefined);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent hover:bg-accent-dark disabled:opacity-50 text-white text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
            Exportar PDF (.pdf)
          </button>
        </div>
      </div>

      {!verificacion.aptoParaExportar && (
        <div
          role="status"
          data-testid="aviso-exportacion-requiere-aprobacion"
          className="rounded-xl bg-surface border border-slate-200 px-4 py-3 flex items-center gap-2.5 text-xs text-slate-600"
        >
          <Lock className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
          <span>
            La exportación oficial en Word y PDF se habilita únicamente cuando la
            planificación alcanza el estado <strong>Aprobada</strong>.
          </span>
        </div>
      )}

      {/* Lista de verificación contra la plantilla oficial */}
      <div
        data-testid="verificacion-formato-oficial"
        className="space-y-3"
      >
        <div className="flex items-center justify-between text-xs font-semibold">
          <span className="uppercase tracking-wider text-primary">
            Verificación contra la plantilla oficial
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-accent-light text-accent-dark">
            {verificacion.cumplidos}/{verificacion.total} criterios cumplidos
          </span>
        </div>

        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {verificacion.criterios.map((criterio) => (
            <li
              key={criterio.id}
              data-testid={`criterio-formato-${criterio.id}`}
              className={`rounded-xl p-3 border flex items-start gap-2.5 text-xs ${
                criterio.cumplido
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50/60 border-amber-200 text-amber-900'
              }`}
            >
              {criterio.cumplido ? (
                <CheckCircle2
                  className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              ) : (
                <XCircle
                  className="w-4 h-4 text-amber-600 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              )}
              <div>
                <p className="font-bold">{criterio.etiqueta}</p>
                <p className="text-[11px] opacity-85">{criterio.detalle}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {/* Vista previa estructurada del documento oficial */}
      {mostrarPreviaOficial && (
        <div
          data-testid="vista-previa-plantilla-oficial"
          className="rounded-2xl border border-slate-300 bg-surface/50 p-5 space-y-4 text-xs"
        >
          <div className="text-center border-b border-slate-300 pb-3 space-y-0.5">
            <p className="font-display text-sm font-bold text-primary uppercase">
              Unidad Educativa Andoas · Planificación Microcurricular ERCA
            </p>
            <p className="text-slate-600">
              {planificacion.datosInformativos.cursoNombre || 'Curso'} ·{' '}
              {planificacion.datosInformativos.materiaNombre || 'Asignatura'} ·
              Unidad {planificacion.unidad} ({planificacion.titulo})
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white p-3.5 rounded-xl border border-slate-200">
            <div>
              <strong className="text-primary">Objetivo de aprendizaje:</strong>
              <p className="text-slate-700 mt-0.5">
                {planificacion.datosInformativos.objetivoAprendizaje || '—'}
              </p>
            </div>
            <div>
              <strong className="text-primary">Estándar / DUA:</strong>
              <p className="text-slate-700 mt-0.5">
                {planificacion.datosInformativos.estandarAprendizaje || '—'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200 text-center">
            <div className="bg-white rounded-xl p-3 border border-slate-200">
              <p className="text-[11px] text-slate-500">Elaborado por</p>
              <p className="font-bold text-primary mt-1">
                {planificacion.datosInformativos.docenteNombre ||
                  'Docente titular'}
              </p>
            </div>
            <div className="bg-white rounded-xl p-3 border border-slate-200">
              <p className="text-[11px] text-slate-500">
                Revisado y aprobado por
              </p>
              <p className="font-bold text-primary mt-1">
                Vicerrectorado · Unidad Educativa Andoas
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
