import { useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  BellRing,
  BookOpenCheck,
  Eye,
  EyeOff,
  GraduationCap,
  Info,
  Loader2,
  Lock,
  ShieldAlert,
  User,
  WifiOff,
} from 'lucide-react';
import { ErrorHttpApi, type RespuestaTokenAcceso } from '../api/clienteHttp';
import {
  servicioAutenticacionApi,
  type MotivoCierreSesion,
  type SolicitudLogin,
} from '../api/autenticacionApi';

export interface PropiedadesPantallaInicioSesion {
  nombreUsuarioInicial?: string;
  motivoCierreSesion?: MotivoCierreSesion;
  alAutenticarExitosamente: (respuesta: RespuestaTokenAcceso) => void;
  /** Ya no se muestra: se conserva para no romper a quien la pase. */
  alVolverAlPanel?: () => void;
  ejecutarLogin?: (solicitud: SolicitudLogin) => Promise<RespuestaTokenAcceso>;
}

interface EstadoErrorAcceso {
  titulo: string;
  mensaje: string;
  esBloqueoTemporal: boolean;
}

function obtenerAvisoCierreSesion(motivo?: MotivoCierreSesion): { titulo: string; detalle: string } | null {
  if (motivo === 'INACTIVIDAD') {
    return {
      titulo: 'Cerramos tu sesión por inactividad',
      detalle: 'Para proteger la información del colegio, la sesión se cierra sola después de un tiempo sin uso.',
    };
  }
  if (motivo === 'TOKEN_EXPIRADO') {
    return { titulo: 'Tu sesión expiró', detalle: 'Vuelve a ingresar para continuar.' };
  }
  if (motivo === 'MANUAL') {
    return { titulo: 'Cerraste sesión', detalle: 'Hasta pronto. Puedes volver a ingresar cuando quieras.' };
  }
  return null;
}

function traducirErrorLogin(error: unknown): EstadoErrorAcceso {
  if (error instanceof ErrorHttpApi) {
    if (error.estado === 423 || error.codigo === 'CUENTA_BLOQUEADA') {
      return {
        titulo: 'Tu cuenta está bloqueada por unos minutos',
        mensaje: 'Hubo varios intentos fallidos seguidos. Espera un momento o pide el desbloqueo en secretaría.',
        esBloqueoTemporal: true,
      };
    }
    if (error.codigo === 'CLAVE_TEMPORAL_USADA') {
      return {
        titulo: 'La clave temporal ya se usó',
        mensaje: 'Sirve para un solo ingreso. Si no alcanzaste a crear tu clave personal, pide otra en secretaría.',
        esBloqueoTemporal: false,
      };
    }
    if (error.codigo === 'CLAVE_TEMPORAL_VENCIDA') {
      return {
        titulo: 'La clave temporal venció',
        mensaje: 'Dura 72 horas desde que se entrega. Pide otra en secretaría.',
        esBloqueoTemporal: false,
      };
    }
    if (error.estado === 401 || error.codigo === 'CREDENCIALES_INVALIDAS') {
      return {
        titulo: 'Usuario o contraseña incorrectos',
        mensaje: 'Revisa que el usuario tenga la forma nombre.apellido. Después de 3 intentos fallidos la cuenta se bloquea por unos minutos.',
        esBloqueoTemporal: false,
      };
    }
    return { titulo: 'No pudimos iniciar tu sesión', mensaje: error.message, esBloqueoTemporal: false };
  }
  return {
    titulo: 'No hay conexión con el servidor',
    mensaje: 'Revisa tu conexión a internet e inténtalo de nuevo.',
    esBloqueoTemporal: false,
  };
}

const VENTAJAS = [
  { icono: BookOpenCheck, titulo: 'Notas y tareas al día', detalle: 'La libreta se calcula igual que la hoja oficial del colegio.' },
  { icono: BellRing, titulo: 'Avisos a tiempo', detalle: 'Los representantes se enteran a tiempo de las notas bajas y las faltas.' },
  { icono: WifiOff, titulo: 'Funciona sin conexión', detalle: 'Registra asistencia y notas aunque se caiga el internet.' },
];

/**
 * Marco de pantalla completa para el acceso: panel institucional a la izquierda (oculto en celulares)
 * y el formulario a la derecha. Lo comparten el inicio de sesión y el cambio de clave inicial.
 */
export function MarcoAcceso({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="min-h-screen grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] bg-white">
      <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-ink text-white p-12 xl:p-16">
        {/* Trama decorativa sutil */}
        <svg aria-hidden="true" className="absolute inset-0 h-full w-full opacity-[0.07]">
          <defs>
            <pattern id="trama-acceso" width="32" height="32" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.5" fill="currentColor" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#trama-acceso)" />
        </svg>
        <div aria-hidden="true" className="absolute -right-40 -bottom-40 h-[28rem] w-[28rem] rounded-full bg-accent/25 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent">
            <GraduationCap className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="leading-tight">
            <p className="text-lg font-semibold tracking-tight">AulaConecta</p>
            <p className="text-sm text-slate-300">Unidad Educativa “Andoas”</p>
          </div>
        </div>

        <div className="relative max-w-md space-y-10">
          <div className="space-y-4">
            <h1 className="text-4xl xl:text-[2.75rem] font-semibold leading-[1.1] tracking-tight">
              El seguimiento académico de tu colegio, en un solo lugar.
            </h1>
            <p className="text-base text-slate-300 leading-relaxed">
              Docentes, estudiantes y familias conectados con la misma información, todos los días.
            </p>
          </div>
          <ul className="space-y-5">
            {VENTAJAS.map(({ icono: Icono, titulo, detalle }) => (
              <li key={titulo} className="flex gap-4">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/10">
                  <Icono className="h-[18px] w-[18px] text-indigo-200" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{titulo}</span>
                  <span className="block text-sm text-slate-400">{detalle}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-slate-400">Puyo, Pastaza · Ecuador</p>
      </aside>

      <main className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-[400px]">{children}</div>
      </main>
    </div>
  );
}

export function PantallaInicioSesion({
  nombreUsuarioInicial = '',
  motivoCierreSesion = null,
  alAutenticarExitosamente,
  ejecutarLogin = (solicitud) => servicioAutenticacionApi.iniciarSesion(solicitud),
}: Readonly<PropiedadesPantallaInicioSesion>) {
  const [nombreUsuario, setNombreUsuario] = useState<string>(nombreUsuarioInicial);
  const [clave, setClave] = useState<string>('');
  const [mostrarClave, setMostrarClave] = useState<boolean>(false);
  const [enviando, setEnviando] = useState<boolean>(false);
  const [errorAcceso, setErrorAcceso] = useState<EstadoErrorAcceso | null>(null);
  const avisoCierre = obtenerAvisoCierreSesion(motivoCierreSesion);

  const manejarEnvio = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const usuarioLimpio = nombreUsuario.trim().toLowerCase();

    if (!usuarioLimpio || !clave) {
      setErrorAcceso({
        titulo: 'Completa los dos campos',
        mensaje: 'Escribe tu usuario y tu contraseña (o la clave temporal que te entregó la secretaría).',
        esBloqueoTemporal: false,
      });
      return;
    }

    setEnviando(true);
    setErrorAcceso(null);
    try {
      const respuesta = await ejecutarLogin({ nombreUsuario: usuarioLimpio, clave });
      alAutenticarExitosamente(respuesta);
    } catch (error) {
      setErrorAcceso(traducirErrorLogin(error));
    } finally {
      setEnviando(false);
    }
  };

  const claseCampo =
    'block w-full h-11 rounded-lg border border-slate-300 bg-white pl-10 text-[15px] text-slate-900 placeholder:text-slate-400 shadow-sm transition-colors focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 disabled:bg-slate-50';

  return (
    <section aria-label="Pantalla de inicio de sesión" data-testid="pantalla-inicio-sesion" className="space-y-8">
      <div className="space-y-2">
        <div className="flex items-center gap-2.5 lg:hidden mb-8">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-ink">
            <GraduationCap className="h-5 w-5 text-white" aria-hidden="true" />
          </div>
          <span className="text-base font-semibold text-slate-900">AulaConecta</span>
        </div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Inicia sesión</h2>
        <p className="text-sm text-slate-500">Ingresa con el usuario que te entregó la secretaría del colegio.</p>
      </div>

      {avisoCierre && !errorAcceso && (
        <div role="status" data-testid="aviso-cierre-sesion" className="flex gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <div>
            <p className="font-medium text-slate-900">{avisoCierre.titulo}</p>
            <p className="text-slate-600">{avisoCierre.detalle}</p>
          </div>
        </div>
      )}

      {errorAcceso && (
        <div
          role="alert"
          data-testid="alerta-error-login"
          className={`flex gap-3 rounded-lg border p-3.5 text-sm ${
            errorAcceso.esBloqueoTemporal ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {errorAcceso.esBloqueoTemporal ? (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          )}
          <div>
            <p className="font-medium">{errorAcceso.titulo}</p>
            <p className="opacity-90">{errorAcceso.mensaje}</p>
          </div>
        </div>
      )}

      <form onSubmit={manejarEnvio} className="space-y-5" noValidate>
        <div className="space-y-1.5">
          <label htmlFor="campo-nombre-usuario" className="block text-sm font-medium text-slate-700">
            Usuario
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              id="campo-nombre-usuario"
              name="nombreUsuario"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="nombre.apellido"
              value={nombreUsuario}
              onChange={(e) => setNombreUsuario(e.target.value)}
              disabled={enviando}
              className={`${claseCampo} pr-4`}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="campo-clave-acceso" className="block text-sm font-medium text-slate-700">
            Contraseña
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              id="campo-clave-acceso"
              name="clave"
              type={mostrarClave ? 'text' : 'password'}
              autoComplete="current-password"
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              disabled={enviando}
              className={`${claseCampo} pr-11`}
            />
            <button
              type="button"
              aria-label={mostrarClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              onClick={() => setMostrarClave((previo) => !previo)}
              className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              {mostrarClave ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={enviando}
          data-testid="boton-enviar-login"
          className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent text-[15px] font-semibold text-white shadow-sm transition-colors hover:bg-accent-dark disabled:opacity-70 cursor-pointer"
        >
          {enviando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>

      <div className="space-y-1.5 border-t border-slate-100 pt-6 text-sm text-slate-500">
        <p>
          <span className="font-medium text-slate-700">¿Es tu primer ingreso?</span> Usa la clave temporal que te entregó la
          secretaría; enseguida te pediremos crear tu propia contraseña.
        </p>
        <p>¿Olvidaste tu contraseña? Acércate a secretaría para que te generen una nueva clave temporal.</p>
      </div>
    </section>
  );
}
