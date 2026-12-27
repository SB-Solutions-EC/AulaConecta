import { useCallback, useEffect, useState } from 'react';
import type { PersonaAcademica, ServicioMatriculasApi } from '../api/matriculasApi';
import { explicarFallo } from '../utilidades/erroresApi';

export type ServicioRepresentantes = Pick<ServicioMatriculasApi, 'listarRepresentantes'>;

export interface EleccionRepresentante {
  representantes: ReadonlyArray<PersonaAcademica>;
  /** Persona elegida en el selector, o null si aún no hay ninguna. */
  elegido: PersonaAcademica | null;
  elegir: (personaId: string) => void;
  cargando: boolean;
  /** Motivo por el que no se puede registrar un contacto, o null si no hay impedimento. */
  impedimento: string | null;
  recargar: () => Promise<void>;
}

/**
 * Carga los representantes de ms-academico y recuerda el elegido. El alta de un contacto necesita la cuenta del
 * representante (usuarioId), que solo sale de su persona: si no se puede obtener, `impedimento` dice por qué.
 */
export function useEleccionRepresentante(
  servicio: ServicioRepresentantes,
  habilitado: boolean,
): EleccionRepresentante {
  const [representantes, setRepresentantes] = useState<ReadonlyArray<PersonaAcademica>>([]);
  const [elegidoId, setElegidoId] = useState('');
  const [cargando, setCargando] = useState(habilitado);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  const recargar = useCallback(async () => {
    if (!habilitado) {
      return;
    }
    setCargando(true);
    try {
      setRepresentantes(await servicio.listarRepresentantes());
      setErrorCarga(null);
    } catch (error) {
      setRepresentantes([]);
      setErrorCarga(explicarFallo(error, 'No se pudo cargar la lista de representantes.'));
    } finally {
      setCargando(false);
    }
  }, [servicio, habilitado]);

  useEffect(() => {
    recargar().catch(() => undefined);
  }, [recargar]);

  const elegido = representantes.find((persona) => persona.id === elegidoId) ?? null;

  let impedimento: string | null = null;
  if (errorCarga) {
    impedimento = `${errorCarga} Sin ella no se puede registrar un contacto.`;
  } else if (!cargando && representantes.length === 0) {
    impedimento = 'No hay representantes disponibles: no se puede registrar un contacto.';
  } else if (elegido && !elegido.usuarioId) {
    impedimento = 'Este representante no tiene una cuenta vinculada: no se puede registrar su contacto.';
  }

  return { representantes, elegido, elegir: setElegidoId, cargando, impedimento, recargar };
}

export function SelectorRepresentante({
  eleccion,
  testId,
}: Readonly<{ eleccion: EleccionRepresentante; testId: string }>) {
  const { representantes, elegido, elegir, cargando, impedimento } = eleccion;
  return (
    <div className="space-y-2">
      <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
        Representante
        <select
          data-testid={testId}
          value={elegido?.id ?? ''}
          onChange={(e) => elegir(e.target.value)}
          disabled={representantes.length === 0}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-60"
        >
          <option value="">
            {cargando ? 'Cargando representantes…' : 'Selecciona un representante'}
          </option>
          {representantes.map((persona) => (
            <option key={persona.id} value={persona.id}>
              {persona.apellidos} {persona.nombres}
            </option>
          ))}
        </select>
      </label>
      {impedimento && (
        <p
          role="status"
          data-testid={`${testId}-impedimento`}
          className="text-xs font-semibold text-amber-800"
        >
          {impedimento}
        </p>
      )}
    </div>
  );
}

/** Lo que ve el representante en lugar del formulario: el servidor solo acepta el alta del personal. */
export function AvisoAltaSoloPersonal() {
  return (
    <section
      data-testid="aviso-alta-solo-personal"
      className="xl:col-span-4 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-2 self-start"
    >
      <h3 className="font-display text-lg font-bold text-primary">¿Necesitas otro número?</h3>
      <p className="text-sm text-slate-600">
        La secretaría del colegio registra los contactos de WhatsApp. Pídele que agregue o corrija tu número.
      </p>
    </section>
  );
}
