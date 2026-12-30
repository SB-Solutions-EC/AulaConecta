import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BellOff,
  CheckCircle2,
  Eye,
  EyeOff,
  Filter,
  Info,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ErrorHttpApi, type CodigoRol } from '../api/clienteHttp';
import {
  enmascararTelefono,
  esTelefonoE164Valido,
  evaluarEstadoConsentimiento,
  normalizarTelefonoE164,
  servicioConsentimientoApi,
  type ContactoConsentimiento,
  type EstadoConsentimiento,
  type ServicioConsentimientoApi,
} from '../api/consentimientoApi';
import { servicioMatriculasApi } from '../api/matriculasApi';
import {
  AvisoAltaSoloPersonal,
  SelectorRepresentante,
  useEleccionRepresentante,
  type ServicioRepresentantes,
} from './SelectorRepresentante';

export interface PropiedadesPantallaConsentimiento {
  rolActivo?: CodigoRol;
  contactosIniciales?: ReadonlyArray<ContactoConsentimiento>;
  omitirCargaRemota?: boolean;
  servicioConsentimiento?: Pick<
    ServicioConsentimientoApi,
    'listarContactos' | 'crearContacto' | 'actualizarConsentimiento'
  >;
  servicioRepresentantes?: ServicioRepresentantes;
}

const CONTACTOS_DEMO: ReadonlyArray<ContactoConsentimiento> = [
  {
    id: 'cont-demo-1',
    representanteId: 'rep-demo-1',
    representanteUsuarioId: 'usr-demo-1',
    estudianteId: 'est-demo-1',
    nombreRepresentante: 'Diego Inventado',
    nombreEstudiante: 'Camila Inventado',
    whatsapp: '+593000000101',
    autorizaAvisos: true,
    fechaAutorizacion: '2026-12-01T14:30:00Z',
    fechaBaja: null,
    version: 1,
  },
  {
    id: 'cont-demo-2',
    representanteId: 'rep-demo-2',
    representanteUsuarioId: 'usr-demo-2',
    estudianteId: 'est-demo-2',
    nombreRepresentante: 'Elena Ficticia',
    nombreEstudiante: 'Daniel Inventado',
    whatsapp: '+593000000202',
    autorizaAvisos: false,
    fechaAutorizacion: '2026-11-20T10:15:00Z',
    fechaBaja: '2026-12-10T16:45:00Z',
    version: 2,
  },
];

const ETIQUETA_ESTADO: Record<EstadoConsentimiento, string> = {
  AUTORIZADO: 'Autorizado',
  BAJA: 'Dado de baja',
  SIN_AUTORIZAR: 'Sin autorizar',
};

const CLASE_ESTADO: Record<EstadoConsentimiento, string> = {
  AUTORIZADO: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  BAJA: 'bg-rose-100 text-rose-800 border-rose-200',
  SIN_AUTORIZAR: 'bg-amber-100 text-amber-800 border-amber-200',
};

function formatearFechaHora(iso?: string | null): string {
  if (!iso) {
    return '—';
  }
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) {
    return iso;
  }
  return fecha.toLocaleString('es-EC', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function esErrorDeNegocio(error: unknown): error is ErrorHttpApi {
  return (
    error instanceof ErrorHttpApi &&
    (error.estado === 400 ||
      error.estado === 401 ||
      error.estado === 403 ||
      error.estado === 404 ||
      error.estado === 409)
  );
}

function extraerMensajeError(error: unknown, respaldo: string): string {
  if (error instanceof ErrorHttpApi) {
    if (error.estado === 409) {
      return 'El contacto fue actualizado por otro usuario. Actualiza la lista e intenta nuevamente.';
    }
    return error.message || respaldo;
  }
  return respaldo;
}

/**
 * Pantalla de registro de contacto, consentimiento expreso y baja ("No recibir avisos") del representante.
 */
export function PantallaConsentimiento({
  rolActivo = 'REPRESENTANTE',
  contactosIniciales = CONTACTOS_DEMO,
  omitirCargaRemota = false,
  servicioConsentimiento = servicioConsentimientoApi,
  servicioRepresentantes = servicioMatriculasApi,
}: Readonly<PropiedadesPantallaConsentimiento> = {}) {
  const [contactos, setContactos] =
    useState<ReadonlyArray<ContactoConsentimiento>>(
      omitirCargaRemota ? contactosIniciales : [],
    );
  const [cargando, setCargando] = useState<boolean>(false);
  const [procesando, setProcesando] = useState<boolean>(false);
  const [modoDemo, setModoDemo] = useState<boolean>(omitirCargaRemota);
  const [mensajeError, setMensajeError] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  const [busqueda, setBusqueda] = useState<string>('');
  const [filtroEstado, setFiltroEstado] = useState<
    'TODOS' | EstadoConsentimiento
  >('TODOS');
  const [telefonosVisibles, setTelefonosVisibles] = useState<Set<string>>(
    () => new Set(),
  );
  const [confirmandoBajaId, setConfirmandoBajaId] = useState<string | null>(
    null,
  );

  // Formulario de nuevo contacto
  // El servidor solo acepta el alta del personal: al representante le responde 403
  const puedeRegistrar = rolActivo !== 'REPRESENTANTE';
  const eleccion = useEleccionRepresentante(
    servicioRepresentantes,
    puedeRegistrar && !omitirCargaRemota,
  );
  const [estudianteId, setEstudianteId] = useState<string>('');
  const [whatsapp, setWhatsapp] = useState<string>('');
  const [autorizaAvisos, setAutorizaAvisos] = useState<boolean>(true);
  const [errorWhatsapp, setErrorWhatsapp] = useState<string | null>(null);

  const cargarContactos = useCallback(async () => {
    if (omitirCargaRemota) {
      return;
    }
    setCargando(true);
    setMensajeError(null);
    try {
      const lista = await servicioConsentimiento.listarContactos();
      if (Array.isArray(lista)) {
        setContactos(lista);
        setModoDemo(false);
      } else {
        setContactos(contactosIniciales);
        setModoDemo(true);
      }
    } catch (error) {
      if (esErrorDeNegocio(error)) {
        setMensajeError(
          extraerMensajeError(
            error,
            'No se pudieron cargar los contactos registrados.',
          ),
        );
      } else {
        setContactos(contactosIniciales);
        setModoDemo(true);
      }
    } finally {
      setCargando(false);
    }
  }, [omitirCargaRemota, servicioConsentimiento, contactosIniciales]);

  useEffect(() => {
    cargarContactos().catch(() => undefined);
  }, [cargarContactos]);

  const resumen = useMemo(() => {
    let autorizados = 0;
    let bajas = 0;
    for (const c of contactos) {
      const estado = evaluarEstadoConsentimiento(c);
      if (estado === 'AUTORIZADO') {
        autorizados += 1;
      } else if (estado === 'BAJA') {
        bajas += 1;
      }
    }
    return {
      total: contactos.length,
      autorizados,
      bajas,
    };
  }, [contactos]);

  const contactosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return contactos.filter((c) => {
      const estado = evaluarEstadoConsentimiento(c);
      if (filtroEstado !== 'TODOS' && estado !== filtroEstado) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        (c.nombreRepresentante ?? '').toLowerCase().includes(q) ||
        (c.nombreEstudiante ?? '').toLowerCase().includes(q) ||
        c.representanteId.toLowerCase().includes(q) ||
        c.estudianteId.toLowerCase().includes(q) ||
        c.whatsapp.toLowerCase().includes(q)
      );
    });
  }, [contactos, busqueda, filtroEstado]);

  const alternarVisibilidadTelefono = (id: string) => {
    setTelefonosVisibles((prev) => {
      const siguiente = new Set(prev);
      if (siguiente.has(id)) {
        siguiente.delete(id);
      } else {
        siguiente.add(id);
      }
      return siguiente;
    });
  };

  const manejarRegistrarContacto = async (evento: FormEvent) => {
    evento.preventDefault();
    setMensajeError(null);
    setMensajeExito(null);

    const telefonoNormalizado = normalizarTelefonoE164(whatsapp);
    if (!esTelefonoE164Valido(telefonoNormalizado)) {
      setErrorWhatsapp(
        'Ingresa un número válido en formato internacional, por ejemplo +593 9XXXXXXXX.',
      );
      return;
    }
    setErrorWhatsapp(null);
    // Con datos de ejemplo por fallo del servicio no se simula ningún cambio: parecería guardado
    if (modoDemo && !omitirCargaRemota) {
      setMensajeError('Sin conexión con el servicio: no se guardó ningún cambio.');
      return;
    }

    const representante = eleccion.elegido;
    const estTrim = estudianteId.trim();
    if (!representante?.usuarioId || !estTrim) {
      setMensajeError(
        'Selecciona el representante y completa el identificador del estudiante.',
      );
      return;
    }
    const datosRepresentante = {
      representanteId: representante.id,
      representanteUsuarioId: representante.usuarioId,
    };

    setProcesando(true);
    try {
      const ahora = new Date().toISOString();
      const nuevo = modoDemo
        ? {
            id: `cont-demo-${Date.now()}`,
            ...datosRepresentante,
            estudianteId: estTrim,
            whatsapp: telefonoNormalizado,
            autorizaAvisos,
            fechaAutorizacion: autorizaAvisos ? ahora : null,
            fechaBaja: null,
            version: 1,
          }
        : await servicioConsentimiento.crearContacto({
            ...datosRepresentante,
            estudianteId: estTrim,
            whatsapp: telefonoNormalizado,
            autorizaAvisos,
          });

      // Registrar de nuevo al mismo representante corrige su contacto: no debe verse dos veces
      setContactos((prev) => [nuevo, ...prev.filter((c) => c.id !== nuevo.id)]);
      setEstudianteId('');
      setWhatsapp('');
      setAutorizaAvisos(true);
      setMensajeExito(
        autorizaAvisos
          ? 'Contacto registrado y avisos autorizados correctamente.'
          : 'Contacto registrado sin autorización de avisos.',
      );
    } catch (error) {
      setMensajeError(
        extraerMensajeError(error, 'No se pudo registrar el contacto.'),
      );
    } finally {
      setProcesando(false);
    }
  };

  const manejarActualizarConsentimiento = async (
    contacto: ContactoConsentimiento,
    autorizar: boolean,
  ) => {
    setMensajeError(null);
    setMensajeExito(null);
    // Con datos de ejemplo por fallo del servicio no se simula ningún cambio: parecería guardado
    if (modoDemo && !omitirCargaRemota) {
      setMensajeError('Sin conexión con el servicio: no se guardó ningún cambio.');
      return;
    }
    setProcesando(true);
    try {
      const ahora = new Date().toISOString();
      const actualizado = modoDemo
        ? {
            ...contacto,
            autorizaAvisos: autorizar,
            fechaAutorizacion: autorizar ? ahora : contacto.fechaAutorizacion,
            fechaBaja: autorizar ? contacto.fechaBaja : ahora,
            version: contacto.version + 1,
          }
        : await servicioConsentimiento.actualizarConsentimiento(contacto.id, {
            autorizaAvisos: autorizar,
            version: contacto.version,
          });

      setContactos((prev) =>
        prev.map((c) => (c.id === contacto.id ? actualizado : c)),
      );
      setConfirmandoBajaId(null);
      setMensajeExito(
        autorizar
          ? 'Se volvió a autorizar el envío de avisos para este contacto.'
          : 'Baja confirmada: no se enviarán nuevos avisos a este contacto.',
      );
    } catch (error) {
      setMensajeError(
        extraerMensajeError(
          error,
          'No se pudo actualizar el consentimiento del contacto.',
        ),
      );
    } finally {
      setProcesando(false);
    }
  };

  return (
    <div
      data-testid="pantalla-consentimiento"
      className="space-y-6 motion-reduce:transition-none"
    >
      {/* Cabecera */}
      <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-accent-light text-accent-dark">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Privacidad y autorización de avisos
          </span>
          <h2 className="font-display text-2xl font-bold text-primary">
            Consentimiento y contactos de avisos
          </h2>
          <p className="text-sm text-slate-600 max-w-3xl">
            Solo enviamos avisos breves por promedio bajo o falta sin justificar,
            nunca notas numéricas exactas ni información de otros estudiantes.
            Puedes darte de baja en cualquier momento.
          </p>
        </div>

        <button
          type="button"
          data-testid="btn-actualizar-consentimiento"
          disabled={cargando}
          onClick={() => {
            cargarContactos().catch(() => undefined);
            eleccion.recargar().catch(() => undefined);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-surface hover:bg-slate-100 text-primary text-sm font-semibold transition-colors cursor-pointer shrink-0 disabled:opacity-60"
        >
          <RefreshCw
            className={`w-4 h-4 ${cargando ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Actualizar
        </button>
      </section>

      {modoDemo && (
        <div
          role="status"
          data-testid="aviso-modo-demo-consentimiento"
          className="bg-accent-light/70 border border-amber-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-xs sm:text-sm text-primary"
        >
          <Info className="w-4 h-4 text-accent-dark shrink-0" aria-hidden="true" />
          <span>
            Datos de ejemplo: no hay conexión con el servicio de notificaciones.
          </span>
        </div>
      )}

      {mensajeError && (
        <div
          role="alert"
          data-testid="error-consentimiento"
          className="bg-rose-50 border border-rose-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-sm text-rose-800"
        >
          <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{mensajeError}</span>
        </div>
      )}

      {mensajeExito && (
        <div
          role="status"
          data-testid="exito-consentimiento"
          className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-sm text-emerald-800"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{mensajeExito}</span>
        </div>
      )}

      {/* Resumen KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <article
          data-testid="kpi-consentimiento-total"
          className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80"
        >
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Contactos registrados
          </p>
          <p className="mt-2 font-display text-3xl font-bold text-primary">
            {resumen.total}
          </p>
        </article>
        <article
          data-testid="kpi-consentimiento-autorizados"
          className="bg-white rounded-2xl p-5 shadow-sm border border-emerald-200/80"
        >
          <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wider">
            Con autorización activa
          </p>
          <p className="mt-2 font-display text-3xl font-bold text-emerald-700">
            {resumen.autorizados}
          </p>
        </article>
        <article
          data-testid="kpi-consentimiento-bajas"
          className="bg-white rounded-2xl p-5 shadow-sm border border-rose-200/80"
        >
          <p className="text-xs font-semibold text-rose-700 uppercase tracking-wider">
            Dados de baja
          </p>
          <p className="mt-2 font-display text-3xl font-bold text-rose-700">
            {resumen.bajas}
          </p>
        </article>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Formulario de registro */}
        {puedeRegistrar ? (
          <form
            data-testid="form-nuevo-consentimiento"
            onSubmit={manejarRegistrarContacto}
            className="xl:col-span-4 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4 self-start"
          >
            <div className="flex items-center gap-2">
              <MessageSquare
                className="w-5 h-5 text-accent-dark"
                aria-hidden="true"
              />
              <h3 className="font-display text-lg font-bold text-primary">
                Registrar contacto
              </h3>
            </div>

            <SelectorRepresentante
              eleccion={eleccion}
              testId="input-representante-consentimiento"
            />

            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              Identificador del estudiante
              <input
                type="text"
                data-testid="input-estudiante-consentimiento"
                value={estudianteId}
                onChange={(e) => setEstudianteId(e.target.value)}
                placeholder="Ej. UUID del estudiante"
                className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              Número de WhatsApp (formato internacional)
              <input
                type="tel"
                data-testid="input-whatsapp-consentimiento"
                value={whatsapp}
                onChange={(e) => {
                  setWhatsapp(e.target.value);
                  if (errorWhatsapp) {
                    setErrorWhatsapp(null);
                  }
                }}
                placeholder="+593 9XXXXXXXX"
                className={`px-3 py-2 rounded-xl border text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent ${
                  errorWhatsapp
                    ? 'border-rose-400 bg-rose-50/40'
                    : 'border-slate-200 bg-surface'
                }`}
              />
            </label>
            {errorWhatsapp && (
              <p
                role="alert"
                data-testid="error-whatsapp-consentimiento"
                className="text-xs font-semibold text-rose-700"
              >
                {errorWhatsapp}
              </p>
            )}

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-surface border border-slate-200/80 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                data-testid="check-autoriza-avisos"
                checked={autorizaAvisos}
                onChange={(e) => setAutorizaAvisos(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-accent focus:ring-accent"
              />
              <span>
                Autorizo expresamente recibir avisos académicos (promedio bajo o
                falta sin justificar) en este número de WhatsApp.
              </span>
            </label>

            <button
              type="submit"
              data-testid="btn-registrar-consentimiento"
              disabled={procesando || eleccion.impedimento !== null}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-dark disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Registrar contacto
            </button>
          </form>
        ) : (
          <AvisoAltaSoloPersonal />
        )}

        {/* Lista y gestión de consentimientos */}
        <section className="xl:col-span-8 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="font-display text-lg font-bold text-primary">
              Contactos y estado de autorización
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Buscar contactos"
                  data-testid="input-buscar-consentimiento"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar representante o estudiante…"
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-surface text-xs text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div className="inline-flex items-center gap-1.5">
                <Filter
                  className="w-3.5 h-3.5 text-accent-dark"
                  aria-hidden="true"
                />
                <select
                  aria-label="Filtrar por estado de consentimiento"
                  data-testid="filtro-estado-consentimiento"
                  value={filtroEstado}
                  onChange={(e) =>
                    setFiltroEstado(
                      e.target.value as 'TODOS' | EstadoConsentimiento,
                    )
                  }
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-surface text-xs font-semibold text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <option value="TODOS">Todos los estados</option>
                  <option value="AUTORIZADO">Autorizado</option>
                  <option value="BAJA">Dado de baja</option>
                  <option value="SIN_AUTORIZAR">Sin autorizar</option>
                </select>
              </div>
            </div>
          </div>

          <ul
            data-testid="lista-contactos-consentimiento"
            className="space-y-3"
          >
            {contactosFiltrados.length === 0 ? (
              <li className="text-sm text-slate-500 py-8 text-center rounded-xl bg-surface border border-dashed border-slate-200">
                No hay contactos que coincidan con el filtro seleccionado.
              </li>
            ) : (
              contactosFiltrados.map((contacto) => {
                const estado = evaluarEstadoConsentimiento(contacto);
                const visible = telefonosVisibles.has(contacto.id);
                const enConfirmacion = confirmandoBajaId === contacto.id;

                return (
                  <li
                    key={contacto.id}
                    data-testid={`tarjeta-contacto-${contacto.id}`}
                    data-estado={estado}
                    className="rounded-2xl bg-surface border border-slate-200/80 p-4 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${CLASE_ESTADO[estado]}`}
                          >
                            {ETIQUETA_ESTADO[estado]}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">
                            v{contacto.version}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-primary">
                          {contacto.nombreRepresentante ||
                            contacto.representanteId}
                        </p>
                        <p className="text-xs text-slate-600">
                          Estudiante:{' '}
                          <span className="font-semibold text-slate-700">
                            {contacto.nombreEstudiante || contacto.estudianteId}
                          </span>
                        </p>
                        <div className="flex items-center gap-2 pt-0.5">
                          <span className="text-xs font-mono font-semibold text-slate-700">
                            {visible
                              ? contacto.whatsapp
                              : enmascararTelefono(contacto.whatsapp)}
                          </span>
                          <button
                            type="button"
                            data-testid={`btn-ver-telefono-${contacto.id}`}
                            aria-label={
                              visible ? 'Ocultar número' : 'Mostrar número'
                            }
                            onClick={() =>
                              alternarVisibilidadTelefono(contacto.id)
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-dark hover:underline cursor-pointer"
                          >
                            {visible ? (
                              <>
                                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                                Ocultar
                              </>
                            ) : (
                              <>
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                Mostrar
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="text-xs text-slate-600 space-y-1 sm:text-right shrink-0">
                        <p>
                          Autorización:{' '}
                          <span className="font-semibold text-slate-700">
                            {formatearFechaHora(contacto.fechaAutorizacion)}
                          </span>
                        </p>
                        <p>
                          Última baja:{' '}
                          <span className="font-semibold text-slate-700">
                            {formatearFechaHora(contacto.fechaBaja)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200/70">
                      {estado === 'AUTORIZADO' ? (
                        enConfirmacion ? (
                          <div
                            data-testid={`confirmacion-baja-${contacto.id}`}
                            className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2"
                          >
                            <span className="text-xs font-semibold text-rose-800">
                              ¿Confirmas que no deseas recibir más avisos en
                              este número?
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setConfirmandoBajaId(null)}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                data-testid={`btn-confirmar-baja-${contacto.id}`}
                                disabled={procesando}
                                onClick={() => {
                                  manejarActualizarConsentimiento(
                                    contacto,
                                    false,
                                  ).catch(() => undefined);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                              >
                                Sí, darme de baja
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            data-testid={`btn-baja-consentimiento-${contacto.id}`}
                            disabled={procesando}
                            onClick={() => setConfirmandoBajaId(contacto.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                            No recibir avisos
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          data-testid={`btn-autorizar-consentimiento-${contacto.id}`}
                          disabled={procesando}
                          onClick={() => {
                            manejarActualizarConsentimiento(
                              contacto,
                              true,
                            ).catch(() => undefined);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Autorizar avisos
                        </button>
                      )}
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </section>
      </div>
    </div>
  );
}
