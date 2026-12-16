import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ClipboardList, Loader2, Plus, Save } from 'lucide-react';
import { ErrorHttpApi } from '../api/clienteHttp';
import {
  calificarTareasApi,
  type AsignacionDocente,
  type CalificarTareasApi,
  type EstudianteCurso,
  type NotaEntrega,
  type TareaAsignacion,
  type Trimestre,
} from '../api/calificarTareasApi';
import { FormularioNuevaActividad } from './FormularioNuevaActividad';

// Calificar tareas, pruebas y proyectos (RF-20, T1120-M). El docente elige su materia y curso, luego la
// actividad, y registra la nota (0 a 10) y la retroalimentación de cada estudiante. Al guardar, al
// estudiante y a su representante les llega el aviso de "nueva nota".

const TIPO: Record<TareaAsignacion['tipo'], string> = { TAREA: 'Tarea', PRUEBA: 'Prueba', PROYECTO: 'Proyecto' };
const COLOR_TIPO: Record<TareaAsignacion['tipo'], string> = {
  TAREA: 'bg-sky-100 text-sky-800',
  PRUEBA: 'bg-amber-100 text-amber-800',
  PROYECTO: 'bg-violet-100 text-violet-800',
};

type EstadoFila = 'sin-cambios' | 'modificada' | 'guardando' | 'guardada' | 'error';

interface Fila {
  matriculaId: string;
  nombre: string;
  nota: string;
  retroalimentacion: string;
  /** Versión vigente en el servidor (0 si todavía no tiene nota). */
  version: number;
  estado: EstadoFila;
  error?: string;
}

/** Valida la nota escrita: número de 0 a 10 con hasta dos decimales (acepta coma decimal). */
export function validarNota(texto: string): { valor: number } | { error: string } {
  const limpio = texto.trim().replace(',', '.');
  if (!limpio) {
    return { error: 'Escribe la nota.' };
  }
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(limpio)) {
    return { error: 'Usa un número con hasta dos decimales.' };
  }
  const valor = Number(limpio);
  if (valor < 0 || valor > 10) {
    return { error: 'La nota va de 0 a 10.' };
  }
  return { valor };
}

const formatoFecha = (texto: string): string =>
  new Date(`${texto}T12:00:00`).toLocaleDateString('es-EC', { day: 'numeric', month: 'short' });

interface PropiedadesPantallaCalificarTareas {
  servicio?: Pick<CalificarTareasApi, 'asignaciones' | 'nombres' | 'tareas' | 'estudiantes' | 'notas' | 'calificar' | 'trimestres' | 'crearTarea'>;
}

export function PantallaCalificarTareas({ servicio = calificarTareasApi }: Readonly<PropiedadesPantallaCalificarTareas>) {
  const [asignaciones, setAsignaciones] = useState<AsignacionDocente[]>([]);
  const [nombres, setNombres] = useState<{ cursos: Map<string, string>; materias: Map<string, string>; anioDeCurso: Map<string, string> }>({
    cursos: new Map(),
    materias: new Map(),
    anioDeCurso: new Map(),
  });
  const [trimestres, setTrimestres] = useState<Trimestre[]>([]);
  const [creando, setCreando] = useState(false);
  const [asignacionId, setAsignacionId] = useState<string>('');
  const [tareas, setTareas] = useState<TareaAsignacion[]>([]);
  const [tareaId, setTareaId] = useState<string>('');
  const [filas, setFilas] = useState<Fila[]>([]);
  const [cargando, setCargando] = useState<'inicio' | 'tareas' | 'notas' | null>('inicio');
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const etiquetaAsignacion = useCallback(
    (a: AsignacionDocente) => `${nombres.materias.get(a.materiaId) ?? 'Materia'} · ${nombres.cursos.get(a.cursoId) ?? 'Curso'}`,
    [nombres],
  );

  // 1. Materias y cursos del docente
  useEffect(() => {
    let vigente = true;
    Promise.all([servicio.asignaciones(), servicio.nombres()])
      .then(([lista, mapas]) => {
        if (!vigente) return;
        setAsignaciones(lista);
        setNombres(mapas);
        setAsignacionId(lista[0]?.id ?? '');
      })
      .catch(() => vigente && setError('No pudimos cargar tus materias. Revisa tu conexión e intenta de nuevo.'))
      .finally(() => vigente && setCargando(null));
    return () => {
      vigente = false;
    };
  }, [servicio]);

  // Trimestres del año lectivo del curso (para deducir el trimestre de una actividad nueva)
  useEffect(() => {
    const asignacion = asignaciones.find((a) => a.id === asignacionId);
    const anio = asignacion ? nombres.anioDeCurso.get(asignacion.cursoId) : undefined;
    if (!anio) {
      setTrimestres([]);
      return;
    }
    let vigente = true;
    servicio
      .trimestres(anio)
      .then((lista) => vigente && setTrimestres(lista))
      .catch(() => vigente && setTrimestres([]));
    return () => {
      vigente = false;
    };
  }, [asignacionId, asignaciones, nombres, servicio]);

  // 2. Actividades de la materia elegida
  useEffect(() => {
    if (!asignacionId) {
      setTareas([]);
      return;
    }
    let vigente = true;
    setCargando('tareas');
    setTareaId('');
    setFilas([]);
    servicio
      .tareas(asignacionId)
      .then((lista) => {
        if (!vigente) return;
        // La más reciente primero: lo normal es calificar lo último que se envió
        const ordenadas = [...lista].sort((a, b) => b.fechaEntrega.localeCompare(a.fechaEntrega));
        setTareas(ordenadas);
        setTareaId(ordenadas[0]?.id ?? '');
      })
      .catch(() => vigente && setError('No pudimos cargar las actividades de esta materia.'))
      .finally(() => vigente && setCargando(null));
    return () => {
      vigente = false;
    };
  }, [asignacionId, servicio]);

  // 3. Estudiantes del curso con su nota en la actividad elegida
  const cargarNotas = useCallback(async () => {
    if (!asignacionId || !tareaId) {
      setFilas([]);
      return;
    }
    setCargando('notas');
    try {
      const [estudiantes, notas] = await Promise.all([servicio.estudiantes(asignacionId), servicio.notas(tareaId)]);
      const porMatricula = new Map<string, NotaEntrega>(notas.map((n) => [n.matriculaId, n]));
      setFilas(
        estudiantes.map((e: EstudianteCurso) => {
          const nota = porMatricula.get(e.matriculaId);
          return {
            matriculaId: e.matriculaId,
            nombre: `${e.estudiante.apellidos} ${e.estudiante.nombres}`,
            nota: nota ? nota.nota.toFixed(2) : '',
            retroalimentacion: nota?.retroalimentacion ?? '',
            version: nota?.version ?? 0,
            estado: 'sin-cambios',
          };
        }),
      );
    } catch {
      setError('No pudimos cargar la lista del curso.');
    } finally {
      setCargando(null);
    }
  }, [asignacionId, tareaId, servicio]);

  useEffect(() => {
    cargarNotas().catch(() => undefined);
  }, [cargarNotas]);

  const cambiar = (matriculaId: string, campo: 'nota' | 'retroalimentacion', valor: string) => {
    setAviso(null);
    setFilas((actuales) => actuales.map((f) => (f.matriculaId === matriculaId ? { ...f, [campo]: valor, estado: 'modificada', error: undefined } : f)));
  };

  const pendientes = filas.filter((f) => f.estado === 'modificada' || f.estado === 'error');
  const calificadas = filas.filter((f) => f.version > 0).length;

  const guardar = async () => {
    setError(null);
    setAviso(null);
    // Se valida todo antes de enviar nada: el docente corrige de una vez
    let hayErrores = false;
    const validadas = filas.map((f) => {
      if (f.estado !== 'modificada' && f.estado !== 'error') return f;
      const resultado = validarNota(f.nota);
      if ('error' in resultado) {
        hayErrores = true;
        return { ...f, estado: 'error' as const, error: resultado.error };
      }
      return f;
    });
    setFilas(validadas);
    if (hayErrores) {
      setError('Revisa las notas marcadas en rojo.');
      return;
    }

    let guardadas = 0;
    let conflictos = 0;
    for (const fila of validadas.filter((f) => f.estado === 'modificada' || f.estado === 'error')) {
      setFilas((actuales) => actuales.map((f) => (f.matriculaId === fila.matriculaId ? { ...f, estado: 'guardando' } : f)));
      try {
        const nota = (validarNota(fila.nota) as { valor: number }).valor;
        const respuesta = await servicio.calificar(tareaId, {
          matriculaId: fila.matriculaId,
          nota,
          retroalimentacion: fila.retroalimentacion.trim() || null,
          version: fila.version,
        });
        guardadas += 1;
        setFilas((actuales) =>
          actuales.map((f) =>
            f.matriculaId === fila.matriculaId ? { ...f, nota: respuesta.nota.toFixed(2), version: respuesta.version, estado: 'guardada', error: undefined } : f,
          ),
        );
      } catch (causa) {
        const esConflicto = causa instanceof ErrorHttpApi && causa.estado === 409;
        if (esConflicto) conflictos += 1;
        const mensaje = esConflicto
          ? 'Otra sesión cambió esta nota. Recarga la lista para ver la vigente.'
          : causa instanceof ErrorHttpApi && causa.estado === 400
            ? causa.message
            : 'No se pudo guardar. Intenta de nuevo.';
        setFilas((actuales) => actuales.map((f) => (f.matriculaId === fila.matriculaId ? { ...f, estado: 'error', error: mensaje } : f)));
      }
    }
    if (guardadas > 0) {
      setAviso(`${guardadas} ${guardadas === 1 ? 'nota guardada' : 'notas guardadas'}. Al estudiante y a su representante les llegó el aviso.`);
    }
    if (conflictos > 0) {
      setError('Algunas notas cambiaron mientras las editabas. Recarga la lista y vuelve a intentarlo.');
    }
  };

  const tareaActual = useMemo(() => tareas.find((t) => t.id === tareaId), [tareas, tareaId]);

  if (cargando === 'inicio') {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500" data-testid="calificar-cargando">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Cargando tus materias…
      </div>
    );
  }

  if (asignaciones.length === 0) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-tarjeta" data-testid="calificar-sin-asignaciones">
        <ClipboardList className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
        <p className="mt-3 font-semibold text-slate-900">Todavía no tienes materias asignadas</p>
        <p className="mt-1 text-sm text-slate-500">Cuando vicerrectorado te asigne una materia y curso, aquí podrás calificar sus actividades.</p>
        {error && <p className="mt-3 text-sm text-rose-700">{error}</p>}
      </section>
    );
  }

  return (
    <div className="space-y-6" data-testid="pantalla-calificar-tareas">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Actividades y notas</h2>
          <p className="text-sm text-slate-500">Crea tareas, pruebas y proyectos, y registra la nota de cada estudiante. Al guardar, el estudiante y su representante reciben el aviso.</p>
        </div>
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 sm:w-72">
          Materia y curso
          <select
            data-testid="selector-asignacion"
            value={asignacionId}
            onChange={(e) => setAsignacionId(e.target.value)}
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          >
            {asignaciones.map((a) => (
              <option key={a.id} value={a.id}>
                {etiquetaAsignacion(a)}
              </option>
            ))}
          </select>
        </label>
      </section>

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <aside aria-label="Actividades" className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Actividades</p>
            <button
              type="button"
              data-testid="boton-nueva-actividad"
              onClick={() => setCreando(true)}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nueva
            </button>
          </div>
          {cargando === 'tareas' && <p className="text-sm text-slate-500">Cargando…</p>}
          {cargando !== 'tareas' && tareas.length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500" data-testid="calificar-sin-tareas">
              Esta materia todavía no tiene actividades. Crea la primera con "Nueva".
            </p>
          )}
          <ul className="space-y-2">
            {tareas.map((t) => {
              const activa = t.id === tareaId;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    data-testid={`actividad-${t.id}`}
                    aria-pressed={activa}
                    onClick={() => {
                      setAviso(null);
                      setError(null);
                      setTareaId(t.id);
                    }}
                    className={`w-full rounded-xl border p-3 text-left transition-colors cursor-pointer ${activa ? 'border-indigo-300 bg-indigo-50 ring-1 ring-indigo-200' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                  >
                    <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${COLOR_TIPO[t.tipo]}`}>{TIPO[t.tipo]}</span>
                    <p className="mt-1.5 line-clamp-2 text-sm font-medium text-slate-900">{t.titulo}</p>
                    <p className="text-xs text-slate-500">Entrega: {formatoFecha(t.fechaEntrega)}</p>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <section aria-label="Notas de la actividad" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-tarjeta">
          {tareaActual ? (
            <>
              <header className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="truncate font-semibold text-slate-900">{tareaActual.titulo}</h3>
                  <p className="text-sm text-slate-500" data-testid="resumen-calificadas">
                    {calificadas} de {filas.length} estudiantes con nota
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="boton-guardar-notas"
                  onClick={() => guardar().catch(() => undefined)}
                  disabled={pendientes.length === 0 || filas.some((f) => f.estado === 'guardando')}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-accent-dark disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  {pendientes.length > 0 ? `Guardar ${pendientes.length} ${pendientes.length === 1 ? 'nota' : 'notas'}` : 'Sin cambios'}
                </button>
              </header>

              {(error || aviso) && (
                <div
                  role={error ? 'alert' : 'status'}
                  data-testid={error ? 'calificar-error' : 'calificar-aviso'}
                  className={`flex items-center gap-2 px-5 py-3 text-sm ${error ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}
                >
                  {error ? <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  {error ?? aviso}
                </div>
              )}

              {cargando === 'notas' ? (
                <p className="p-5 text-sm text-slate-500">Cargando la lista del curso…</p>
              ) : filas.length === 0 ? (
                <p className="p-5 text-sm text-slate-500">El curso no tiene estudiantes matriculados.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {filas.map((f) => (
                    <li key={f.matriculaId} data-testid={`fila-nota-${f.matriculaId}`} className="grid gap-3 p-4 sm:grid-cols-[1fr_110px] sm:items-start md:grid-cols-[minmax(0,220px)_110px_1fr]">
                      <div className="min-w-0 pt-2">
                        <p className="truncate text-sm font-medium text-slate-900">{f.nombre}</p>
                        <p className="text-xs text-slate-500">
                          {f.estado === 'guardando' ? 'Guardando…' : f.estado === 'guardada' ? 'Guardada' : f.version > 0 ? 'Con nota' : 'Sin nota'}
                        </p>
                      </div>
                      <div>
                        <label className="sr-only" htmlFor={`nota-${f.matriculaId}`}>
                          Nota de {f.nombre}
                        </label>
                        <input
                          id={`nota-${f.matriculaId}`}
                          data-testid={`input-nota-${f.matriculaId}`}
                          inputMode="decimal"
                          placeholder="0 – 10"
                          value={f.nota}
                          onChange={(e) => cambiar(f.matriculaId, 'nota', e.target.value)}
                          aria-invalid={f.estado === 'error'}
                          className={`h-10 w-full rounded-lg border px-3 text-right text-sm tabular-nums focus:outline-none focus:ring-2 ${f.estado === 'error' ? 'border-rose-400 focus:ring-rose-200' : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-200'}`}
                        />
                      </div>
                      <div className="sm:col-span-2 md:col-span-1">
                        <label className="sr-only" htmlFor={`retro-${f.matriculaId}`}>
                          Retroalimentación para {f.nombre}
                        </label>
                        <textarea
                          id={`retro-${f.matriculaId}`}
                          data-testid={`input-retro-${f.matriculaId}`}
                          rows={1}
                          maxLength={1000}
                          placeholder="Retroalimentación (opcional)"
                          value={f.retroalimentacion}
                          onChange={(e) => cambiar(f.matriculaId, 'retroalimentacion', e.target.value)}
                          className="min-h-10 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                        />
                        {f.error && (
                          <p className="mt-1 text-xs text-rose-700" data-testid={`error-nota-${f.matriculaId}`}>
                            {f.error}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="p-8 text-center text-sm text-slate-500">Elige una actividad para registrar sus notas.</p>
          )}
        </section>
      </div>
      {creando && (
        <FormularioNuevaActividad
          asignacionId={asignacionId}
          etiquetaAsignacion={(() => {
            const a = asignaciones.find((x) => x.id === asignacionId);
            return a ? etiquetaAsignacion(a) : '';
          })()}
          trimestres={trimestres}
          alCrear={(solicitud) => servicio.crearTarea(solicitud)}
          alCerrar={() => setCreando(false)}
          alCreada={(tarea) => {
            setCreando(false);
            setTareas((actuales) => [tarea, ...actuales.filter((t) => t.id !== tarea.id)].sort((a, b) => b.fechaEntrega.localeCompare(a.fechaEntrega)));
            setTareaId(tarea.id);
            setError(null);
            setAviso(`Actividad "${tarea.titulo}" creada. Ya aparece en el calendario del curso.`);
          }}
        />
      )}
    </div>
  );
}
