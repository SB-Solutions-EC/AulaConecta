import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { ErrorHttpApi, type CodigoRol } from '../api/clienteHttp';
import {
  enmascararTelefono,
  evaluarEstadoConsentimiento,
  type ContactoConsentimiento,
  type EstadoConsentimiento,
} from '../api/consentimientoApi';
import {
  detectarDatosSensiblesEnPlantilla,
  normalizarWhatsapp,
  previsualizarPlantilla,
  servicioContactosRepresentanteApi,
  type MotivoPlantilla,
  type PlantillaAviso,
  type ServicioContactosRepresentanteApi,
} from '../api/contactosRepresentanteApi';
import { servicioMatriculasApi } from '../api/matriculasApi';
import {
  AvisoAltaSoloPersonal,
  SelectorRepresentante,
  useEleccionRepresentante,
  type ServicioRepresentantes,
} from './SelectorRepresentante';

export interface PropiedadesPantallaContactosRepresentante {
  rolActivo?: CodigoRol;
  contactosIniciales?: ReadonlyArray<ContactoConsentimiento>;
  plantillasIniciales?: ReadonlyArray<PlantillaAviso>;
  omitirCargaRemota?: boolean;
  servicioContactos?: Pick<
    ServicioContactosRepresentanteApi,
    'listarContactos' | 'crearContacto' | 'listarPlantillas'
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

const PLANTILLAS_DEMO: ReadonlyArray<PlantillaAviso> = [
  {
    id: 'pl-1',
    codigo: 'CONFIRMACION_AUTORIZACION',
    nombreMeta: 'confirmacion_autorizacion',
    texto:
      'Hola {{1}}, confirmamos tu autorización para recibir avisos académicos de {{2}} en la Unidad Educativa Andoas. Puedes darte de baja en cualquier momento.',
    activa: true,
    version: 1,
  },
  {
    id: 'pl-2',
    codigo: 'PROMEDIO_BAJO',
    nombreMeta: 'alerta_promedio_bajo',
    texto:
      'Hola {{1}}, le informamos que {{2}} tiene un promedio menor a 7 en {{3}}. Le invitamos a acercarse a conversar con {{4}}, a cargo de la materia. Puede revisar el detalle en AulaConecta.',
    activa: true,
    version: 1,
  },
  {
    id: 'pl-3',
    codigo: 'FALTA_SIN_JUSTIFICAR',
    nombreMeta: 'alerta_falta_sin_justificar',
    texto:
      'Hola {{1}}, le informamos que {{2}} registra una falta sin justificar el {{3}} en {{4}}. Si tiene justificación, puede registrarla en AulaConecta o acercarse a conversar con {{5}}, a cargo de la materia.',
    activa: true,
    version: 1,
  },
  {
    id: 'pl-4',
    codigo: 'TAREA_BAJA',
    nombreMeta: 'tarea_baja',
    texto:
      'Hola {{1}}, le informamos que {{2}} obtuvo una nota menor a 7 en la tarea {{3}} de {{4}}. Le invitamos a acercarse a conversar con {{5}}, a cargo de la materia. Puede revisar el detalle en AulaConecta.',
    activa: true,
    version: 1,
  },
];

const ORDEN_PLANTILLAS: ReadonlyArray<MotivoPlantilla> = [
  'CONFIRMACION_AUTORIZACION',
  'PROMEDIO_BAJO',
  'FALTA_SIN_JUSTIFICAR',
  'TAREA_BAJA',
];

const ETIQUETA_PLANTILLA: Record<MotivoPlantilla, string> = {
  CONFIRMACION_AUTORIZACION: 'Confirmación',
  PROMEDIO_BAJO: 'Promedio bajo',
  FALTA_SIN_JUSTIFICAR: 'Inasistencia',
  TAREA_BAJA: 'Tarea con nota baja',
};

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

function extraerMensajeError(error: unknown, respaldo: string): string {
  if (error instanceof ErrorHttpApi) {
    return error.message || respaldo;
  }
  return respaldo;
}

/**
 * Pantalla de contactos del representante, verificación E.164 de WhatsApp
 * y vista previa de las 3 plantillas oficiales de avisos sin datos sensibles.
 */
export function PantallaContactosRepresentante({
  rolActivo = 'SECRETARIA',
  contactosIniciales = CONTACTOS_DEMO,
  plantillasIniciales = PLANTILLAS_DEMO,
  omitirCargaRemota = false,
  servicioContactos = servicioContactosRepresentanteApi,
  servicioRepresentantes = servicioMatriculasApi,
}: Readonly<PropiedadesPantallaContactosRepresentante> = {}) {
  const [contactos, setContactos] =
    useState<ReadonlyArray<ContactoConsentimiento>>(
      omitirCargaRemota ? contactosIniciales : [],
    );
  const [plantillas, setPlantillas] =
    useState<ReadonlyArray<PlantillaAviso>>(plantillasIniciales);
  const [cargando, setCargando] = useState<boolean>(false);
  const [procesando, setProcesando] = useState<boolean>(false);
  const [modoDemo, setModoDemo] = useState<boolean>(omitirCargaRemota);
  const [mensajeError, setMensajeError] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  const [busqueda, setBusqueda] = useState<string>('');
  const [telefonosVisibles, setTelefonosVisibles] = useState<Set<string>>(
    () => new Set(),
  );
  const [contactoSeleccionadoId, setContactoSeleccionadoId] = useState<string>(
    contactosIniciales[0]?.id ?? '',
  );
  const [motivoActivo, setMotivoActivo] = useState<MotivoPlantilla>(
    'CONFIRMACION_AUTORIZACION',
  );

  // Formulario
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

  const resultadoWhatsapp = useMemo(
    () => (whatsapp.trim() ? normalizarWhatsapp(whatsapp) : null),
    [whatsapp],
  );

  const cargarDatos = useCallback(async () => {
    if (omitirCargaRemota) {
      return;
    }
    setCargando(true);
    setMensajeError(null);
    try {
      const [listaContactos, listaPlantillas] = await Promise.all([
        servicioContactos.listarContactos(),
        // El representante no puede leer las plantillas (403): eso no debe ocultar sus contactos
        servicioContactos.listarPlantillas().catch(() => plantillasIniciales),
      ]);
      if (Array.isArray(listaContactos)) {
        setContactos(listaContactos);
        setContactoSeleccionadoId((prev) => prev || listaContactos[0]?.id || '');
      }
      if (Array.isArray(listaPlantillas) && listaPlantillas.length > 0) {
        setPlantillas(listaPlantillas);
      } else {
        setPlantillas(plantillasIniciales);
      }
      setModoDemo(false);
    } catch {
      setContactos(contactosIniciales);
      setPlantillas(plantillasIniciales);
      setContactoSeleccionadoId(contactosIniciales[0]?.id ?? '');
      setModoDemo(true);
    } finally {
      setCargando(false);
    }
  }, [
    omitirCargaRemota,
    servicioContactos,
    contactosIniciales,
    plantillasIniciales,
  ]);

  useEffect(() => {
    cargarDatos().catch(() => undefined);
  }, [cargarDatos]);

  const contactosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) {
      return contactos;
    }
    return contactos.filter(
      (c) =>
        (c.nombreRepresentante ?? '').toLowerCase().includes(q) ||
        (c.nombreEstudiante ?? '').toLowerCase().includes(q) ||
        c.representanteId.toLowerCase().includes(q) ||
        c.estudianteId.toLowerCase().includes(q) ||
        c.whatsapp.toLowerCase().includes(q),
    );
  }, [contactos, busqueda]);

  const contactoSeleccionado = useMemo(
    () =>
      contactos.find((c) => c.id === contactoSeleccionadoId) ??
      contactos[0] ??
      null,
    [contactos, contactoSeleccionadoId],
  );

  const plantillaActiva = useMemo(
    () =>
      plantillas.find((p) => p.codigo === motivoActivo) ??
      PLANTILLAS_DEMO.find((p) => p.codigo === motivoActivo)!,
    [plantillas, motivoActivo],
  );

  const textoVistaPrevia = useMemo(
    () =>
      previsualizarPlantilla(plantillaActiva.texto, {
        1:
          contactoSeleccionado?.nombreRepresentante ||
          contactoSeleccionado?.representanteId ||
          'Representante',
        2:
          contactoSeleccionado?.nombreEstudiante ||
          contactoSeleccionado?.estudianteId ||
          'Estudiante',
        // Del 3 en adelante cada plantilla usa sus propias variables (datos de ejemplo)
        ...(motivoActivo === 'FALTA_SIN_JUSTIFICAR'
          ? { 3: '18/12/2026', 4: 'Matemática', 5: 'Rosa Ficticia' }
          : motivoActivo === 'TAREA_BAJA'
            ? { 3: 'Ejercicios de fracciones', 4: 'Matemática', 5: 'Rosa Ficticia' }
            : { 3: 'Matemática', 4: 'Rosa Ficticia' }),
      }),
    [plantillaActiva.texto, contactoSeleccionado, motivoActivo],
  );

  const problemasPrivacidad = useMemo(
    () => detectarDatosSensiblesEnPlantilla(plantillaActiva.texto),
    [plantillaActiva.texto],
  );

  const alternarVisibilidad = (id: string) => {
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

  const manejarGuardarContacto = async (evento: FormEvent) => {
    evento.preventDefault();
    setMensajeError(null);
    setMensajeExito(null);

    const validacion = normalizarWhatsapp(whatsapp);
    if (!validacion.valido) {
      setErrorWhatsapp(validacion.error);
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
            whatsapp: validacion.normalizado,
            autorizaAvisos,
            fechaAutorizacion: autorizaAvisos ? ahora : null,
            fechaBaja: null,
            version: 1,
          }
        : await servicioContactos.crearContacto({
            ...datosRepresentante,
            estudianteId: estTrim,
            whatsapp: validacion.normalizado,
            autorizaAvisos,
          });

      // Registrar de nuevo al mismo representante corrige su contacto: no debe verse dos veces
      setContactos((prev) => [nuevo, ...prev.filter((c) => c.id !== nuevo.id)]);
      setContactoSeleccionadoId(nuevo.id);
      setEstudianteId('');
      setWhatsapp('');
      setAutorizaAvisos(true);
      setMensajeExito(
        `Contacto guardado correctamente con el número ${validacion.normalizado}.`,
      );
    } catch (error) {
      setMensajeError(
        extraerMensajeError(error, 'No se pudo guardar el contacto.'),
      );
    } finally {
      setProcesando(false);
    }
  };

  return (
    <div
      data-testid="pantalla-contactos-representante"
      className="space-y-6 motion-reduce:transition-none"
    >
      {/* Cabecera */}
      <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-accent-light text-accent-dark">
            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Directorio de WhatsApp y plantillas
          </span>
          <h2 className="font-display text-2xl font-bold text-primary">
            Contactos del representante
          </h2>
          <p className="text-sm text-slate-600 max-w-3xl">
            Registra y verifica el número celular en formato internacional antes
            de habilitar avisos, y consulta el texto exacto de las plantillas
            oficiales que se envían.
          </p>
        </div>

        <button
          type="button"
          data-testid="btn-actualizar-contactos"
          disabled={cargando}
          onClick={() => {
            cargarDatos().catch(() => undefined);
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
          data-testid="aviso-modo-demo-contactos"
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
          data-testid="error-contactos-representante"
          className="bg-rose-50 border border-rose-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-sm text-rose-800"
        >
          <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{mensajeError}</span>
        </div>
      )}

      {mensajeExito && (
        <div
          role="status"
          data-testid="exito-contactos-representante"
          className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-sm text-emerald-800"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{mensajeExito}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Formulario de alta y verificación */}
        {puedeRegistrar ? (
          <form
            data-testid="form-contacto-representante"
            onSubmit={manejarGuardarContacto}
            className="xl:col-span-4 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4 self-start"
          >
            <div className="flex items-center gap-2">
              <Plus className="w-5 h-5 text-accent-dark" aria-hidden="true" />
              <h3 className="font-display text-lg font-bold text-primary">
                Nuevo contacto verificado
              </h3>
            </div>

            <SelectorRepresentante
              eleccion={eleccion}
              testId="input-contacto-representante"
            />

            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              Estudiante
              <input
                type="text"
                data-testid="input-contacto-estudiante"
                value={estudianteId}
                onChange={(e) => setEstudianteId(e.target.value)}
                placeholder="UUID del estudiante"
                className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              Número de WhatsApp
              <input
                type="tel"
                data-testid="input-whatsapp-contacto"
                value={whatsapp}
                onChange={(e) => {
                  setWhatsapp(e.target.value);
                  if (errorWhatsapp) {
                    setErrorWhatsapp(null);
                  }
                }}
                placeholder="09XXXXXXXX o +593 9XXXXXXXX"
                className={`px-3 py-2 rounded-xl border text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent ${
                  errorWhatsapp
                    ? 'border-rose-400 bg-rose-50/40'
                    : 'border-slate-200 bg-surface'
                }`}
              />
            </label>

            {resultadoWhatsapp?.valido && (
              <p
                data-testid="preview-e164-contacto"
                className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2"
              >
                Formato verificado:{' '}
                <span className="font-mono">{resultadoWhatsapp.normalizado}</span>
              </p>
            )}

            {errorWhatsapp && (
              <p
                role="alert"
                data-testid="error-whatsapp-contacto"
                className="text-xs font-semibold text-rose-700"
              >
                {errorWhatsapp}
              </p>
            )}

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-surface border border-slate-200/80 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                data-testid="check-autorizar-contacto"
                checked={autorizaAvisos}
                onChange={(e) => setAutorizaAvisos(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-accent focus:ring-accent"
              />
              <span>El representante autoriza recibir avisos en este número.</span>
            </label>

            <button
              type="submit"
              data-testid="btn-guardar-contacto"
              disabled={procesando || eleccion.impedimento !== null}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-dark disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              Guardar contacto
            </button>
          </form>
        ) : (
          <AvisoAltaSoloPersonal />
        )}

        {/* Directorio y vista previa de plantillas */}
        <div className="xl:col-span-8 space-y-6">
          <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="font-display text-lg font-bold text-primary">
                Contactos registrados ({contactosFiltrados.length})
              </h3>
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Buscar contacto"
                  data-testid="input-buscar-contacto"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar por nombre o número…"
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-surface text-xs text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
            </div>

            <ul
              data-testid="lista-contactos-representante"
              className="space-y-2.5"
            >
              {contactosFiltrados.length === 0 ? (
                <li className="text-sm text-slate-500 py-6 text-center rounded-xl bg-surface border border-dashed border-slate-200">
                  No se encontraron contactos con ese criterio.
                </li>
              ) : (
                contactosFiltrados.map((contacto) => {
                  const estado = evaluarEstadoConsentimiento(contacto);
                  const visible = telefonosVisibles.has(contacto.id);
                  const seleccionado = contactoSeleccionado?.id === contacto.id;

                  return (
                    <li
                      key={contacto.id}
                      data-testid={`contacto-item-${contacto.id}`}
                      className={`rounded-2xl p-4 border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        seleccionado
                          ? 'bg-accent-light/40 border-accent'
                          : 'bg-surface border-slate-200/80'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${CLASE_ESTADO[estado]}`}
                          >
                            {ETIQUETA_ESTADO[estado]}
                          </span>
                          <span className="text-sm font-bold text-primary">
                            {contacto.nombreRepresentante ||
                              contacto.representanteId}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">
                          Estudiante:{' '}
                          <span className="font-semibold text-slate-700">
                            {contacto.nombreEstudiante || contacto.estudianteId}
                          </span>
                        </p>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-semibold text-slate-700">
                            {visible
                              ? contacto.whatsapp
                              : enmascararTelefono(contacto.whatsapp)}
                          </span>
                          <button
                            type="button"
                            data-testid={`btn-ver-numero-${contacto.id}`}
                            aria-label={
                              visible ? 'Ocultar número' : 'Mostrar número'
                            }
                            onClick={() => alternarVisibilidad(contacto.id)}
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

                      <button
                        type="button"
                        data-testid={`btn-previsualizar-contacto-${contacto.id}`}
                        onClick={() => setContactoSeleccionadoId(contacto.id)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-surface text-xs font-semibold text-primary cursor-pointer shrink-0"
                      >
                        <MessageSquare
                          className="w-3.5 h-3.5 text-accent-dark"
                          aria-hidden="true"
                        />
                        Ver mensajes
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </section>

          {/* Vista previa de plantillas oficiales */}
          <section
            data-testid="panel-plantillas-whatsapp"
            className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <MessageSquare
                  className="w-5 h-5 text-emerald-600"
                  aria-hidden="true"
                />
                <h3 className="font-display text-lg font-bold text-primary">
                  Plantillas oficiales de WhatsApp
                </h3>
              </div>

              <span
                data-testid="badge-privacidad-plantilla"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                  problemasPrivacidad.length === 0
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                {problemasPrivacidad.length === 0
                  ? 'Sin datos sensibles'
                  : `${problemasPrivacidad.length} observaciones`}
              </span>
            </div>

            <div
              role="tablist"
              aria-label="Seleccionar plantilla de mensaje"
              className="flex flex-wrap gap-2"
            >
              {ORDEN_PLANTILLAS.map((codigo) => (
                <button
                  key={codigo}
                  type="button"
                  role="tab"
                  aria-selected={motivoActivo === codigo}
                  data-testid={`tab-plantilla-${codigo}`}
                  onClick={() => setMotivoActivo(codigo)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    motivoActivo === codigo
                      ? 'bg-primary text-white border-primary'
                      : 'bg-surface text-slate-600 border-slate-200 hover:text-primary'
                  }`}
                >
                  {ETIQUETA_PLANTILLA[codigo]}
                </button>
              ))}
            </div>

            <div
              data-testid="vista-previa-mensaje-whatsapp"
              className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-1.5"
            >
              <p className="text-[11px] font-semibold text-emerald-800">
                Vista previa · Destinatario:{' '}
                {contactoSeleccionado?.nombreRepresentante ||
                  contactoSeleccionado?.representanteId ||
                  'Representante'}
              </p>
              <p className="text-sm text-slate-800 leading-relaxed">
                {textoVistaPrevia}
              </p>
              {plantillaActiva.nombreMeta && (
                <p className="text-[11px] font-mono text-slate-500 pt-1">
                  Plantilla: {plantillaActiva.nombreMeta}
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
