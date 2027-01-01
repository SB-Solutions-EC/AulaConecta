import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ArrowRight, BookOpenCheck, CheckCircle2, ChevronRight, ClipboardCheck, X } from 'lucide-react';
import { clienteHttp, type CodigoRol, type RespuestaTokenAcceso } from './api/clienteHttp';
import {
  normalizarRolesAsignados,
  resolverRolActivo,
  servicioAutenticacionApi,
  TIEMPO_INACTIVIDAD_POR_DEFECTO_MS,
  type MotivoCierreSesion,
} from './api/autenticacionApi';
import { alertasApi, type AlertaAcademica } from './api/alertasApi';
import { notasTareasApi, type NotaTarea } from './api/notasTareasApi';
import { servicioPlanificacionesApi, type Planificacion } from './api/planificacionesApi';
import { LayoutPwa, nombreVisible } from './componentes/LayoutPwa';
import { MarcoAcceso, PantallaInicioSesion } from './componentes/PantallaInicioSesion';
import { PantallaCambioClaveInicial } from './componentes/PantallaCambioClaveInicial';
import { PantallaConfiguracionAcademica } from './componentes/PantallaConfiguracionAcademica';
import { PantallaDocentes } from './componentes/PantallaDocentes';
import { PantallaMatricula } from './componentes/PantallaMatricula';
import { PantallaImportacion } from './componentes/PantallaImportacion';
import { PantallaImportadorCalificaciones } from './componentes/PantallaImportadorCalificaciones';
import { PantallaLibretaCalificaciones } from './componentes/PantallaLibretaCalificaciones';
import { PantallaAsistencia } from './componentes/PantallaAsistencia';
import { PantallaComportamiento } from './componentes/PantallaComportamiento';
import { PantallaParametros } from './componentes/PantallaParametros';
import { PantallaPlanificacion } from './componentes/PantallaPlanificacion';
import { PantallaEstandares } from './componentes/PantallaEstandares';
import { PantallaValoracionLogros } from './componentes/PantallaValoracionLogros';
import { PantallaTableroAdministrador } from './componentes/PantallaTableroAdministrador';
import { PantallaTableroEstudiante } from './componentes/PantallaTableroEstudiante';
import { PantallaTareas } from './componentes/PantallaTareas';
import { PantallaCalificarTareas } from './componentes/PantallaCalificarTareas';
import { PantallaMisTareas } from './componentes/PantallaMisTareas';
import { PantallaVistaRepresentante } from './componentes/PantallaVistaRepresentante';
import { PantallaConsentimiento } from './componentes/PantallaConsentimiento';
import { PantallaContactosRepresentante } from './componentes/PantallaContactosRepresentante';
import { PantallaEnvioAvisos } from './componentes/PantallaEnvioAvisos';
import { PantallaHistorialNotificaciones } from './componentes/PantallaHistorialNotificaciones';
import { PanelRepresentante } from './componentes/PanelRepresentante';
import {
  CATALOGO_MODULOS,
  METADATOS_ROLES,
  RutaProtegida,
  buscarModuloPorRuta,
  obtenerModulosPorRol,
  type DefinicionModuloNavegacion,
} from './rutas/rutasProtegidas';
import { borrarDatosLocales, prepararAlmacenamientoDeCuenta } from './almacenamiento';
import { useEstadoConexionYCola } from './offline/useEstadoConexionYCola';
import { useCierrePorInactividad } from './sesion/useCierrePorInactividad';

export interface PropiedadesApp {
  tiempoInactividadMs?: number;
}

/** Roles que reciben alertas de promedio bajo al ingresar (la secretaría no ve notas). */
const ROLES_CON_ALERTAS: CodigoRol[] = ['ADMIN', 'DOCENTE', 'ESTUDIANTE', 'REPRESENTANTE'];

/**
 * Alertas que el estudiante ya vio, guardadas en su navegador: la ventana solo vuelve a saltar si aparece una
 * alerta nueva o si cambia la nota. Si el navegador no deja guardar, la ventana simplemente vuelve a aparecer.
 */
const firmaAlerta = (a: AlertaAcademica): string => `${a.calificacionId}:${a.notaFinal}`;
/** Una nota corregida por el docente sube de versión: vuelve a avisarse. */
const firmaNota = (n: NotaTarea): string => `${n.id}:${n.version}`;
type TipoVistas = 'alertas' | 'notas';
const claveVistas = (tipo: TipoVistas, usuarioId: string): string => `aulaconecta:${tipo}-vistas:${usuarioId}`;

function leerVistas(tipo: TipoVistas, usuarioId: string): Set<string> {
  try {
    const guardado = window.localStorage.getItem(claveVistas(tipo, usuarioId));
    return new Set(guardado ? (JSON.parse(guardado) as string[]) : []);
  } catch {
    return new Set();
  }
}

function guardarVistas(tipo: TipoVistas, usuarioId: string, firmas: string[]): void {
  try {
    window.localStorage.setItem(claveVistas(tipo, usuarioId), JSON.stringify(firmas));
  } catch {
    // Sin almacenamiento disponible: no pasa nada, solo se volverá a mostrar
  }
}

/** Roles a los que se avisa cuando el docente califica una tarea, prueba o proyecto. */
const ROLES_CON_NOTAS: CodigoRol[] = ['ESTUDIANTE', 'REPRESENTANTE'];

/** Contador rojo junto al módulo donde se revisan las alertas. */
function contadoresMenu(rol: CodigoRol, cantidad: number): Record<string, number> {
  if (cantidad === 0) {
    return {};
  }
  const modulo: Partial<Record<CodigoRol, string>> = {
    DOCENTE: 'calificaciones-asistencia',
    ESTUDIANTE: 'seguimiento-estudiantil',
    REPRESENTANTE: 'vista-representante',
    ADMIN: 'tablero-administrador',
  };
  return modulo[rol] ? { [modulo[rol] as string]: cantidad } : {};
}

/** Dónde se revisa el detalle de una alerta, según el rol. */
const RUTA_DETALLE_ALERTA: Partial<Record<CodigoRol, string>> = {
  ADMIN: '/tablero-administrador',
  DOCENTE: '/calificaciones',
  ESTUDIANTE: '/seguimiento',
  REPRESENTANTE: '/representante',
};

export default function App({ tiempoInactividadMs = TIEMPO_INACTIVIDAD_POR_DEFECTO_MS }: Readonly<PropiedadesApp> = {}) {
  const [enLinea, setEnLinea] = useState<boolean>(navigator.onLine);
  // Sin sesión hasta iniciar sesión: nunca hay un usuario de ejemplo
  const [autenticado, setAutenticado] = useState<boolean>(false);
  const [rolesAsignados, setRolesAsignados] = useState<CodigoRol[]>([]);
  const [rolActivo, setRolActivo] = useState<CodigoRol>('ESTUDIANTE');
  const [rutaActiva, setRutaActiva] = useState<string>('/panel');
  const [debeCambiarClave, setDebeCambiarClave] = useState<boolean>(false);
  const [nombreUsuario, setNombreUsuario] = useState<string>('');
  const [motivoCierreSesion, setMotivoCierreSesion] = useState<MotivoCierreSesion>(null);
  const [alertas, setAlertas] = useState<AlertaAcademica[]>([]);
  const [alertasAbiertas, setAlertasAbiertas] = useState<boolean>(false);
  // El estudiante que ya vio la alerta no tiene pendiente la campana (el aviso sigue en el inicio y el tablero)
  const [alertasVistas, setAlertasVistas] = useState<boolean>(false);
  const [usuarioId, setUsuarioId] = useState<string>('');
  // Notas de tareas que el estudiante o el representante todavía no ha visto (aviso de "nueva nota")
  const [notasNuevas, setNotasNuevas] = useState<NotaTarea[]>([]);
  // Planificaciones que esperan una acción: devueltas con observaciones (docente) o por revisar (vicerrectorado)
  const [planesPendientes, setPlanesPendientes] = useState<Planificacion[]>([]);
  const { cambiosPendientes, descartarCambio } = useEstadoConexionYCola(autenticado);

  const finalizarSesion = useCallback((motivo: MotivoCierreSesion) => {
    setAutenticado(false);
    setDebeCambiarClave(false);
    setNombreUsuario('');
    setRolesAsignados([]);
    setAlertas([]);
    setAlertasAbiertas(false);
    setAlertasVistas(false);
    setNotasNuevas([]);
    setPlanesPendientes([]);
    setRutaActiva('/panel');
    setMotivoCierreSesion(motivo);
    servicioAutenticacionApi.cerrarSesion().catch(() => undefined);
    // Cierre manual, por inactividad o por 401: no deben quedar datos cifrados ni la clave en el navegador
    borrarDatosLocales().catch(() => undefined);
  }, []);

  useCierrePorInactividad({
    activo: autenticado,
    tiempoLimiteMs: tiempoInactividadMs,
    alExpirarPorInactividad: () => finalizarSesion('INACTIVIDAD'),
  });

  useEffect(() => {
    const manejarOnline = () => setEnLinea(true);
    const manejarOffline = () => setEnLinea(false);
    window.addEventListener('online', manejarOnline);
    window.addEventListener('offline', manejarOffline);
    const cancelarExpiracion = clienteHttp.alExpirarSesion(() => finalizarSesion('TOKEN_EXPIRADO'));
    const cancelarCambioClave = clienteHttp.alRequerirCambioClave(() => setDebeCambiarClave(true));
    return () => {
      window.removeEventListener('online', manejarOnline);
      window.removeEventListener('offline', manejarOffline);
      cancelarExpiracion();
      cancelarCambioClave();
    };
  }, [finalizarSesion]);

  // Alertas de promedio bajo: se consultan al ingresar y se muestran de inmediato si hay alguna
  const consultaAlertas = useRef(0);
  const cargarAlertas = useCallback(async (roles: CodigoRol[], mostrar: boolean, idCuenta = '') => {
    if (!roles.some((rol) => ROLES_CON_ALERTAS.includes(rol))) {
      setAlertas([]);
      return;
    }
    const numero = ++consultaAlertas.current;
    // Si un servicio no responde, se sigue sin esa parte: nunca se bloquea el ingreso
    const [lista, notas] = await Promise.all([
      alertasApi.listar().catch(() => [] as AlertaAcademica[]),
      roles.some((rol) => ROLES_CON_NOTAS.includes(rol)) ? notasTareasApi.listar().catch(() => [] as NotaTarea[]) : Promise.resolve([] as NotaTarea[]),
    ]);
    if (numero !== consultaAlertas.current) {
      return;
    }
    const validas = Array.isArray(lista) ? lista : [];
    setAlertas(validas);
    // El estudiante solo ve la ventana con alertas nuevas; las que ya vio quedan en el inicio y el tablero
    const soloEstudiante = roles.length === 1 && roles[0] === 'ESTUDIANTE';
    const vistas = soloEstudiante ? leerVistas('alertas', idCuenta) : new Set<string>();
    const nuevas = validas.filter((a) => !vistas.has(firmaAlerta(a)));
    setAlertasVistas(soloEstudiante && nuevas.length === 0);

    const notasVistas = leerVistas('notas', idCuenta);
    const notasSinVer = (Array.isArray(notas) ? notas : []).filter((n) => !notasVistas.has(firmaNota(n)));
    setNotasNuevas(notasSinVer);

    if (mostrar && (nuevas.length > 0 || notasSinVer.length > 0)) {
      setAlertasAbiertas(true);
    }
  }, []);

  // Se consultan al entrar y cada vez que se vuelve al inicio, para que el aviso no quede desactualizado
  useEffect(() => {
    const estado = ESTADO_PLAN_PENDIENTE[rolActivo];
    if (!autenticado || debeCambiarClave || !estado || rutaActiva !== '/panel') {
      if (!estado) {
        setPlanesPendientes([]);
      }
      return undefined;
    }
    let vigente = true;
    servicioPlanificacionesApi
      .listarPlanificaciones({ estado })
      .then((lista) => {
        if (vigente) {
          setPlanesPendientes(Array.isArray(lista) ? lista : []);
        }
      })
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, [autenticado, debeCambiarClave, rolActivo, rutaActiva]);

  /** Al cerrar la ventana: las notas nuevas quedan vistas y, para el estudiante, también las alertas. */
  const marcarVistas = () => {
    setAlertasAbiertas(false);
    setAlertasVistas(true);
    if (rolActivo === 'ESTUDIANTE') {
      guardarVistas('alertas', usuarioId, alertas.map(firmaAlerta));
    }
    if (notasNuevas.length > 0) {
      const anteriores = leerVistas('notas', usuarioId);
      notasNuevas.forEach((n) => anteriores.add(firmaNota(n)));
      guardarVistas('notas', usuarioId, [...anteriores].slice(-500));
      setNotasNuevas([]);
    }
  };

  const manejarAutenticacionExitosa = (respuesta: RespuestaTokenAcceso) => {
    const rolesCuenta = normalizarRolesAsignados(respuesta.usuario.roles);
    const cambioPendiente = Boolean(respuesta.usuario.debeCambiarClave);
    setAutenticado(true);
    setMotivoCierreSesion(null);
    setNombreUsuario(respuesta.usuario.nombreUsuario);
    setUsuarioId(respuesta.usuario.id);
    setDebeCambiarClave(cambioPendiente);
    setRolesAsignados(rolesCuenta);
    setRolActivo((rolPrevio) => resolverRolActivo(rolesCuenta, rolPrevio));
    setRutaActiva('/panel');
    setAlertasVistas(false);
    // Si entra otra cuenta distinta a la anterior, primero se borran los datos locales de la previa
    prepararAlmacenamientoDeCuenta(respuesta.usuario.id)
      .catch(() => undefined)
      .then(() => (cambioPendiente ? undefined : cargarAlertas(rolesCuenta, true, respuesta.usuario.id)))
      .catch(() => undefined);
  };

  if (!autenticado) {
    return (
      <MarcoAcceso>
        <PantallaInicioSesion motivoCierreSesion={motivoCierreSesion} alAutenticarExitosamente={manejarAutenticacionExitosa} />
      </MarcoAcceso>
    );
  }

  if (debeCambiarClave) {
    return (
      <MarcoAcceso>
        <PantallaCambioClaveInicial
          nombreUsuario={nombreUsuario}
          alCambiarClaveExitosamente={(respuesta) => {
            manejarAutenticacionExitosa(respuesta);
          }}
        />
      </MarcoAcceso>
    );
  }

  const moduloActual = buscarModuloPorRuta(rutaActiva) ?? CATALOGO_MODULOS[0];
  const rutaDetalle = RUTA_DETALLE_ALERTA[rolActivo];

  return (
    <LayoutPwa
      rolActivo={rolActivo}
      rolesAsignados={rolesAsignados}
      rutaActiva={moduloActual.ruta}
      enLinea={enLinea}
      nombreUsuario={nombreUsuario}
      debeCambiarClave={debeCambiarClave}
      alCambiarRol={(rol) => {
        setRolActivo(rol);
        setRutaActiva('/panel');
      }}
      alNavegar={setRutaActiva}
      alCerrarSesion={() => finalizarSesion('MANUAL')}
      cantidadAlertas={
        (ROLES_CON_ALERTAS.includes(rolActivo) && !(rolActivo === 'ESTUDIANTE' && alertasVistas) ? alertas.length : 0) +
        (ROLES_CON_NOTAS.includes(rolActivo) ? notasNuevas.length : 0) +
        (ESTADO_PLAN_PENDIENTE[rolActivo] ? planesPendientes.length : 0)
      }
      contadoresMenu={contadoresMenu(rolActivo, alertas.length)}
      cambiosPendientes={cambiosPendientes}
      alDescartarCambio={(operationId) => {
        descartarCambio(operationId).catch(() => undefined);
      }}
      alAbrirAlertas={
        ROLES_CON_ALERTAS.includes(rolActivo)
          ? () => setAlertasAbiertas(true)
          : planesPendientes.length > 0
            ? () => setRutaActiva('/planificaciones')
            : undefined
      }
    >
      <RutaProtegida
        autenticado={autenticado}
        debeCambiarClave={debeCambiarClave}
        rolActivo={rolActivo}
        rolesPermitidos={moduloActual.rolesPermitidos}
        tituloModulo={moduloActual.etiqueta}
        nombreUsuario={nombreUsuario}
        motivoCierreSesion={motivoCierreSesion}
        alAutenticarSesion={manejarAutenticacionExitosa}
        alVolverAlPanel={() => setRutaActiva('/panel')}
      >
        <ContenidoModulo
          ruta={moduloActual.ruta}
          rolActivo={rolActivo}
          nombreUsuario={nombreUsuario}
          alertas={ROLES_CON_ALERTAS.includes(rolActivo) ? alertas : []}
          planesPendientes={ESTADO_PLAN_PENDIENTE[rolActivo] ? planesPendientes : []}
          alNavegar={setRutaActiva}
          alVerAlertas={() => setAlertasAbiertas(true)}
        />
      </RutaProtegida>

      {alertasAbiertas && (
        <ModalAlertas
          alertas={alertas}
          notasNuevas={ROLES_CON_NOTAS.includes(rolActivo) ? notasNuevas : []}
          rolActivo={rolActivo}
          alCerrar={marcarVistas}
          alVerDetalle={
            rutaDetalle
              ? () => {
                  marcarVistas();
                  setRutaActiva(rutaDetalle);
                }
              : undefined
          }
          alVerNotas={() => {
            marcarVistas();
            setRutaActiva('/tareas');
          }}
        />
      )}
    </LayoutPwa>
  );
}

interface PropiedadesContenido {
  ruta: string;
  rolActivo: CodigoRol;
  nombreUsuario: string;
  alertas: AlertaAcademica[];
  planesPendientes?: Planificacion[];
  alNavegar: (ruta: string) => void;
  alVerAlertas: () => void;
}

function ContenidoModulo({ ruta, rolActivo, nombreUsuario, alertas, planesPendientes, alNavegar, alVerAlertas }: Readonly<PropiedadesContenido>) {
  switch (ruta) {
    case '/panel':
      return (
        <VistaInicio
          rolActivo={rolActivo}
          nombreUsuario={nombreUsuario}
          alertas={alertas}
          planesPendientes={planesPendientes}
          alNavegar={alNavegar}
          alVerAlertas={alVerAlertas}
        />
      );
    case '/tablero-administrador':
      return <PantallaTableroAdministrador />;
    case '/configuracion-academica':
      return <PantallaConfiguracionAcademica />;
    case '/docentes':
      return <PantallaDocentes />;
    case '/matriculas':
      return <PantallaMatricula />;
    case '/importacion':
      return <PantallaImportacion />;
    case '/planificaciones':
      return <PantallaPlanificacion rolActivo={rolActivo} nombreDocente={nombreUsuario} />;
    case '/calificaciones':
      return <PantallaLibretaCalificaciones />;
    case '/importar-calificaciones':
      return <PantallaImportadorCalificaciones />;
    case '/asistencia':
      return <PantallaAsistencia />;
    case '/comportamiento':
      return <PantallaComportamiento />;
    case '/parametros':
      return <PantallaParametros />;
    case '/estandares':
      return <PantallaEstandares />;
    case '/valoracion-logros':
      return <PantallaValoracionLogros />;
    case '/tareas':
      // El estudiante consulta sus actividades reales; el docente las crea y califica en «Actividades y notas»
      return rolActivo === 'ESTUDIANTE' ? <PantallaMisTareas /> : <PantallaTareas rolActivo={rolActivo} nombreUsuario={nombreUsuario} />;
    case '/calificar-tareas':
      return <PantallaCalificarTareas />;
    case '/seguimiento':
      return <PantallaTableroEstudiante rolActivo={rolActivo} />;
    case '/horario':
      return <PantallaTableroEstudiante rolActivo={rolActivo} seccion="horario" />;
    case '/representante':
      return <PantallaVistaRepresentante />;
    case '/consentimiento':
      return <PantallaConsentimiento rolActivo={rolActivo} />;
    case '/contactos':
      return <PantallaContactosRepresentante rolActivo={rolActivo} />;
    case '/envio-avisos':
      return <PantallaEnvioAvisos rolActivo={rolActivo} />;
    case '/avisos':
      return <PantallaHistorialNotificaciones rolActivo={rolActivo} />;
    default:
      return <VistaInicio rolActivo={rolActivo} nombreUsuario={nombreUsuario} alertas={alertas} alNavegar={alNavegar} alVerAlertas={alVerAlertas} />;
  }
}

function saludo(): string {
  const hora = new Date().getHours();
  if (hora < 12) {
    return 'Buenos días';
  }
  return hora < 19 ? 'Buenas tardes' : 'Buenas noches';
}

const TEXTO_ALERTA: Record<CodigoRol, (n: number) => string> = {
  ADMIN: (n) => `${n} ${n === 1 ? 'estudiante tiene' : 'estudiantes tienen'} una materia con promedio menor a 7.`,
  SECRETARIA: () => '',
  DOCENTE: (n) => `${n} ${n === 1 ? 'estudiante de tus cursos tiene' : 'estudiantes de tus cursos tienen'} promedio menor a 7.`,
  ESTUDIANTE: (n) => `Tienes ${n} ${n === 1 ? 'materia' : 'materias'} con promedio menor a 7.`,
  REPRESENTANTE: (n) => `Tu representado tiene ${n} ${n === 1 ? 'materia' : 'materias'} con promedio menor a 7.`,
};

/** Estado de planificación que pide acción a cada rol. */
const ESTADO_PLAN_PENDIENTE: Partial<Record<CodigoRol, 'CON_OBSERVACIONES' | 'EN_REVISION'>> = {
  DOCENTE: 'CON_OBSERVACIONES',
  ADMIN: 'EN_REVISION',
};

function AvisoPlanificaciones({ rolActivo, planes, alAbrir }: Readonly<{ rolActivo: CodigoRol; planes: Planificacion[]; alAbrir: () => void }>) {
  const docente = rolActivo === 'DOCENTE';
  const n = planes.length;
  const titulo = docente
    ? n === 1
      ? `Tu planificación «${planes[0].titulo}» fue devuelta con observaciones`
      : `${n} planificaciones devueltas con observaciones`
    : n === 1
      ? 'Una planificación espera tu revisión'
      : `${n} planificaciones esperan tu revisión`;
  const detalle = docente
    ? 'Revisa lo que señaló el Vicerrectorado, corrige y vuelve a enviarla.'
    : planes.map((p) => `Unidad ${p.unidad} · ${p.titulo}`).slice(0, 3).join(' — ');
  return (
    <section
      data-testid="aviso-planificaciones"
      className="flex flex-col gap-4 rounded-xl border border-amber-200 bg-amber-50 p-5 sm:flex-row sm:items-center"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-100">
        <BookOpenCheck className="h-5 w-5 text-amber-700" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-amber-900">{titulo}</p>
        <p className="text-sm text-amber-800">{detalle}</p>
      </div>
      <button
        type="button"
        onClick={alAbrir}
        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-amber-700 cursor-pointer"
      >
        {docente ? 'Corregir' : 'Revisar'}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </section>
  );
}

function VistaInicio({
  rolActivo,
  nombreUsuario,
  alertas,
  planesPendientes = [],
  alNavegar,
  alVerAlertas,
}: Readonly<Omit<PropiedadesContenido, 'ruta'>>) {
  const accesos = obtenerModulosPorRol(rolActivo).filter((m) => m.ruta !== '/panel');
  const primerNombre = nombreVisible(nombreUsuario).split(' ')[0] || 'de nuevo';

  return (
    <div className="space-y-8" data-testid="vista-inicio">
      <section className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">
          {saludo()}, {primerNombre}
        </h2>
        <p className="text-sm text-slate-500">{METADATOS_ROLES[rolActivo].resumen}</p>
      </section>

      {planesPendientes.length > 0 && (
        <AvisoPlanificaciones rolActivo={rolActivo} planes={planesPendientes} alAbrir={() => alNavegar('/planificaciones')} />
      )}

      {rolActivo === 'REPRESENTANTE' ? (
        <PanelRepresentante alertas={alertas} alVerNotas={() => alNavegar('/representante')} />
      ) : alertas.length > 0 ? (
        <section
          role="alert"
          data-testid="aviso-alertas-inicio"
          className="flex flex-col gap-4 rounded-xl border border-rose-200 bg-rose-50 p-5 sm:flex-row sm:items-center"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rose-100">
            <AlertTriangle className="h-5 w-5 text-rose-600" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-rose-900">Alerta de promedio bajo</p>
            <p className="text-sm text-rose-800">{TEXTO_ALERTA[rolActivo](alertas.length)}</p>
          </div>
          <button
            type="button"
            onClick={alVerAlertas}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-rose-700 cursor-pointer"
          >
            Ver detalle
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </section>
      ) : (
        ROLES_CON_ALERTAS.includes(rolActivo) && (
          <section className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-900">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            Todo en orden: no hay materias con promedio menor a 7.
          </section>
        )
      )}

      {accesos.length > 0 && (
        <section aria-label="Accesos rápidos" className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Accesos rápidos</h3>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {accesos.map((modulo) => (
              <TarjetaAcceso key={modulo.id} modulo={modulo} alAbrir={() => alNavegar(modulo.ruta)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function TarjetaAcceso({ modulo, alAbrir }: Readonly<{ modulo: DefinicionModuloNavegacion; alAbrir: () => void }>) {
  return (
    <button
      type="button"
      data-testid={`acceso-${modulo.id}`}
      onClick={alAbrir}
      className="group flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-5 text-left shadow-tarjeta transition-all hover:border-indigo-200 hover:shadow-flotante cursor-pointer"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold text-slate-900">{modulo.etiqueta}</p>
        <p className="line-clamp-2 text-sm leading-relaxed text-slate-500">{modulo.descripcion}</p>
      </div>
      <ChevronRight className="mt-0.5 h-5 w-5 shrink-0 text-slate-300 transition-colors group-hover:text-indigo-500" aria-hidden="true" />
    </button>
  );
}

interface PropiedadesModalAlertas {
  alertas: AlertaAcademica[];
  notasNuevas?: NotaTarea[];
  rolActivo: CodigoRol;
  alCerrar: () => void;
  alVerDetalle?: () => void;
  alVerNotas?: () => void;
}

const TIPO_ACTIVIDAD: Record<NotaTarea['tarea']['tipo'], string> = { TAREA: 'Tarea', PRUEBA: 'Prueba', PROYECTO: 'Proyecto' };

/** "Sacaste 5.50 en Taller de fracciones" / "Camila sacó 5.50 en…" / "2 notas por debajo de 7". */
function tituloNotaBaja(bajas: NotaTarea[], rol: CodigoRol): string {
  if (bajas.length > 1) {
    return `${bajas.length} notas por debajo de 7`;
  }
  const [nota] = bajas;
  const quien = rol === 'REPRESENTANTE' ? `${nota.estudiante.nombres} sacó` : 'Sacaste';
  return `${quien} ${nota.nota.toFixed(2)} en ${nota.tarea.titulo}`;
}

function colorNota(nota: number): string {
  return nota < 5 ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800';
}

/** Ventana que aparece al ingresar cuando hay materias con promedio menor a 7. */
function ModalAlertas({ alertas, notasNuevas = [], rolActivo, alCerrar, alVerDetalle, alVerNotas }: Readonly<PropiedadesModalAlertas>) {
  const soloNotas = alertas.length === 0 && notasNuevas.length > 0;
  // Una nota de tarea menor a 7 se avisa en rojo y va primero: es lo que no se puede pasar por alto
  const notasBajas = notasNuevas.filter((n) => n.nota < 7);
  const notasOrdenadas = [...notasBajas, ...notasNuevas.filter((n) => n.nota >= 7)];
  const notaBajaSola = soloNotas && notasBajas.length > 0;
  const botonCerrar = useRef<HTMLButtonElement>(null);
  const mostrarEstudiante = rolActivo !== 'ESTUDIANTE';
  // Para la familia, el aviso tiene que ser imposible de pasar por alto
  const impactoFamilia = rolActivo === 'REPRESENTANTE' && alertas.length > 0;
  const impacto = impactoFamilia || notaBajaSola;
  const nombres = [...new Set(alertas.map((a) => a.estudiante.nombres))];

  useEffect(() => {
    botonCerrar.current?.focus();
    const desbordeAnterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const alPresionarTecla = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') {
        alCerrar();
      }
    };
    window.addEventListener('keydown', alPresionarTecla);
    return () => {
      window.removeEventListener('keydown', alPresionarTecla);
      document.body.style.overflow = desbordeAnterior;
    };
  }, [alCerrar]);

  // Se monta en <body>: así el fondo oscuro cubre también la barra lateral y el encabezado
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-4 sm:items-center">
      <button type="button" aria-label="Cerrar" onClick={alCerrar} className="absolute inset-0 bg-slate-900/50" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-alertas"
        data-testid="modal-alertas"
        className="relative w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-flotante"
      >
        <div className={`flex items-start gap-4 p-6 ${impacto ? 'bg-rose-600 text-white' : 'border-b border-slate-100'}`}>
          <span className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${impacto ? 'bg-white/15' : soloNotas ? 'bg-indigo-100' : 'bg-rose-100'}`}>
            {impacto && <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-white/25 motion-reduce:hidden" />}
            {soloNotas && !notaBajaSola ? (
              <ClipboardCheck className="relative h-5 w-5 text-indigo-600" aria-hidden="true" />
            ) : (
              <AlertTriangle className={`relative h-5 w-5 ${impacto ? 'text-white' : 'text-rose-600'}`} aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="titulo-alertas" className={`text-lg font-semibold ${impacto ? 'text-white' : 'text-slate-900'}`}>
              {impactoFamilia
                ? `Atención: ${nombres.join(' y ')} ${nombres.length === 1 ? 'tiene' : 'tienen'} notas bajas`
                : alertas.length > 0
                  ? 'Alerta de promedio bajo'
                  : notaBajaSola
                    ? tituloNotaBaja(notasBajas, rolActivo)
                    : soloNotas
                      ? notasNuevas.length === 1 ? 'Nueva nota registrada' : `${notasNuevas.length} notas nuevas`
                      : 'Sin alertas'}
            </h2>
            <p className={`text-sm ${impacto ? 'text-rose-100' : 'text-slate-500'}`}>
              {alertas.length > 0
                ? TEXTO_ALERTA[rolActivo](alertas.length)
                : notaBajaSola
                  ? 'Revisa la retroalimentación del docente y pregunta lo que no te quedó claro.'
                  : soloNotas
                    ? 'El docente calificó una actividad.'
                    : 'No hay materias con promedio menor a 7.'}
            </p>
          </div>
          <button
            ref={botonCerrar}
            type="button"
            aria-label="Cerrar alertas"
            onClick={alCerrar}
            className={`-mr-2 -mt-2 flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer ${impacto ? 'text-white/80 hover:bg-white/10 hover:text-white' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'}`}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {alertas.length > 0 && (
          <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {alertas.map((alerta) => (
              <li key={alerta.calificacionId} data-testid="alerta-item" className="flex items-center gap-4 px-6 py-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">
                    {mostrarEstudiante ? `${alerta.estudiante.nombres} ${alerta.estudiante.apellidos}` : alerta.materia.nombre}
                  </p>
                  <p className="truncate text-sm text-slate-500">
                    {mostrarEstudiante ? `${alerta.materia.nombre} · ` : ''}
                    {alerta.curso.nivel} {alerta.curso.paralelo} · Trimestre {alerta.trimestre}
                  </p>
                </div>
                <span className={`shrink-0 rounded-md px-2.5 py-1 font-semibold tabular-nums ${impacto ? 'text-2xl text-rose-600' : `text-sm ${colorNota(alerta.notaFinal)}`}`}>
                  {alerta.notaFinal.toFixed(2)}
                  {alerta.cualitativo ? <span className="ml-1 font-normal opacity-80">{alerta.cualitativo}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        )}

        {notasNuevas.length > 0 && (
          <section aria-label="Notas nuevas" data-testid="notas-nuevas" className="border-t border-slate-100">
            {!soloNotas && <p className="px-6 pt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Notas nuevas</p>}
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {notasOrdenadas.map((nota) => (
                <li
                  key={nota.id}
                  data-testid="nota-nueva-item"
                  data-baja={nota.nota < 7 ? 'si' : 'no'}
                  className={`flex items-center gap-4 px-6 py-4 ${nota.nota < 7 ? 'bg-rose-50/60' : ''}`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-900">{nota.tarea.titulo}</p>
                    <p className="truncate text-sm text-slate-500">
                      {mostrarEstudiante ? `${nota.estudiante.nombres} · ` : ''}
                      {nota.materia.nombre} · {TIPO_ACTIVIDAD[nota.tarea.tipo]}
                    </p>
                    {nota.nota < 7 && <p className="text-xs font-semibold text-rose-700">Por debajo de 7</p>}
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2.5 py-1 font-semibold tabular-nums ${nota.nota < 7 ? 'text-2xl text-rose-600' : 'text-sm bg-emerald-100 text-emerald-800'}`}
                  >
                    {nota.nota.toFixed(2)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex flex-col-reverse gap-2 bg-slate-50 px-6 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={alCerrar}
            className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Entendido
          </button>
          {alVerDetalle && alertas.length > 0 && (
            <button
              type="button"
              onClick={alVerDetalle}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-dark cursor-pointer"
            >
              {rolActivo === 'DOCENTE' ? 'Abrir libreta' : 'Ver detalle'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {alVerNotas && soloNotas && (
            <button
              type="button"
              onClick={alVerNotas}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-dark cursor-pointer"
            >
              Ver mis tareas
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
