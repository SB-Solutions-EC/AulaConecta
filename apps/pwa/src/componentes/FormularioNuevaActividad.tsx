import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';
import { ErrorHttpApi } from '../api/clienteHttp';
import type { SolicitudNuevaTarea, TareaAsignacion, Trimestre } from '../api/calificarTareasApi';

// Crear una tarea, prueba o proyecto (RF-19) con el contrato real de POST /tareas. El trimestre se deduce
// de la fecha de entrega: así el docente no puede poner una fecha fuera del trimestre.

interface PropiedadesFormulario {
  asignacionId: string;
  etiquetaAsignacion: string;
  trimestres: Trimestre[];
  alCrear: (solicitud: SolicitudNuevaTarea) => Promise<TareaAsignacion>;
  alCerrar: () => void;
  alCreada: (tarea: TareaAsignacion) => void;
}

/** Trimestre que contiene la fecha (AAAA-MM-DD); las fechas ISO se comparan bien como texto. */
export function trimestreDeFecha(trimestres: Trimestre[], fecha: string): Trimestre | undefined {
  return trimestres.find((t) => fecha >= t.inicio && fecha <= t.fin);
}

const ENLACE_SEGURO = /^https?:\/\/[^\s]+$/i;

export function FormularioNuevaActividad({ asignacionId, etiquetaAsignacion, trimestres, alCrear, alCerrar, alCreada }: Readonly<PropiedadesFormulario>) {
  const [tipo, setTipo] = useState<TareaAsignacion['tipo']>('TAREA');
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [fecha, setFecha] = useState('');
  const [bloque, setBloque] = useState<'1' | '2' | ''>('1');
  const [enlace, setEnlace] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const primerCampo = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    primerCampo.current?.focus();
    const alTecla = (e: KeyboardEvent) => e.key === 'Escape' && alCerrar();
    window.addEventListener('keydown', alTecla);
    return () => window.removeEventListener('keydown', alTecla);
  }, [alCerrar]);

  const trimestre = fecha ? trimestreDeFecha(trimestres, fecha) : undefined;

  const enviar = async (evento: FormEvent) => {
    evento.preventDefault();
    setError(null);
    const tituloLimpio = titulo.trim();
    if (tituloLimpio.length < 2) {
      setError('Escribe un título de al menos 2 caracteres.');
      return;
    }
    if (!fecha) {
      setError('Elige la fecha de entrega.');
      return;
    }
    if (!trimestre) {
      setError('La fecha de entrega no cae dentro de ningún trimestre del año lectivo.');
      return;
    }
    if (trimestre.cerrado) {
      setError(`El trimestre ${trimestre.numero} ya está cerrado.`);
      return;
    }
    if (enlace.trim() && !ENLACE_SEGURO.test(enlace.trim())) {
      setError('El enlace debe empezar con http:// o https://');
      return;
    }
    setEnviando(true);
    try {
      const creada = await alCrear({
        asignacionId,
        periodoId: trimestre.id,
        tipo,
        bloque: bloque ? Number(bloque) : null,
        titulo: tituloLimpio,
        descripcion: descripcion.trim() || null,
        fechaEntrega: fecha,
        enlaceRecurso: enlace.trim() || null,
      });
      alCreada(creada);
    } catch (causa) {
      setError(causa instanceof ErrorHttpApi && causa.estado === 400 ? causa.message : 'No se pudo crear la actividad. Intenta de nuevo.');
    } finally {
      setEnviando(false);
    }
  };

  const campo = 'h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200';

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-4 sm:items-center">
      <button type="button" aria-label="Cerrar" onClick={alCerrar} className="absolute inset-0 bg-slate-900/50" />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-nueva-actividad"
        data-testid="formulario-nueva-actividad"
        onSubmit={(e) => {
          enviar(e).catch(() => undefined);
        }}
        className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-flotante"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-6">
          <div>
            <h2 id="titulo-nueva-actividad" className="text-lg font-semibold text-slate-900">
              Nueva actividad
            </h2>
            <p className="text-sm text-slate-500">{etiquetaAsignacion}</p>
          </div>
          <button type="button" aria-label="Cerrar formulario" onClick={alCerrar} className="-mr-2 -mt-2 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium text-slate-700">
              Tipo
              <select ref={primerCampo} data-testid="nueva-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TareaAsignacion['tipo'])} className={campo}>
                <option value="TAREA">Tarea</option>
                <option value="PRUEBA">Prueba</option>
                <option value="PROYECTO">Proyecto</option>
              </select>
            </label>
            <label className="space-y-1 text-sm font-medium text-slate-700">
              Cuenta como
              <select data-testid="nueva-bloque" value={bloque} onChange={(e) => setBloque(e.target.value as '1' | '2' | '')} className={campo}>
                <option value="1">Aporte del bloque 1</option>
                <option value="2">Aporte del bloque 2</option>
                <option value="">No es aporte</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1 text-sm font-medium text-slate-700">
            Título
            <input data-testid="nueva-titulo" value={titulo} maxLength={150} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej.: Taller de fracciones" className={campo} />
          </label>

          <label className="block space-y-1 text-sm font-medium text-slate-700">
            Indicaciones <span className="font-normal text-slate-400">(opcional)</span>
            <textarea
              data-testid="nueva-descripcion"
              value={descripcion}
              maxLength={2000}
              rows={3}
              onChange={(e) => setDescripcion(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium text-slate-700">
              Fecha de entrega
              <input data-testid="nueva-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={campo} />
              <span className="block text-xs font-normal text-slate-500" data-testid="nueva-trimestre">
                {fecha ? (trimestre ? `Trimestre ${trimestre.numero}${trimestre.cerrado ? ' (cerrado)' : ''}` : 'Fuera de los trimestres') : ' '}
              </span>
            </label>
            <label className="space-y-1 text-sm font-medium text-slate-700">
              Enlace de apoyo <span className="font-normal text-slate-400">(opcional)</span>
              <input data-testid="nueva-enlace" type="url" value={enlace} onChange={(e) => setEnlace(e.target.value)} placeholder="https://" className={campo} />
            </label>
          </div>

          {error && (
            <p role="alert" data-testid="nueva-error" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 bg-slate-50 px-6 py-4 sm:flex-row sm:justify-end">
          <button type="button" onClick={alCerrar} className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
            Cancelar
          </button>
          <button
            type="submit"
            data-testid="nueva-guardar"
            disabled={enviando}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-dark disabled:opacity-60 cursor-pointer"
          >
            {enviando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Crear actividad
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
