import { useEffect, useState, type ReactNode } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  CalendarCog,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  FileUp,
  GraduationCap,
  HeartHandshake,
  Home,
  LogOut,
  Menu,
  MoreHorizontal,
  PenLine,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { CodigoRol } from '../api/clienteHttp';
import { normalizarRolesAsignados } from '../api/autenticacionApi';
import {
  METADATOS_ROLES,
  ORDEN_ROLES,
  obtenerModulosPorRol,
  type DefinicionModuloNavegacion,
} from '../rutas/rutasProtegidas';
import type { CambioEnCola } from '../offline/colaCambios';
import { IndicadorConexionCola } from './IndicadorConexionCola';

export interface PropiedadesLayoutPwa {
  rolActivo: CodigoRol;
  rolesAsignados?: readonly CodigoRol[];
  rutaActiva: string;
  enLinea: boolean;
  nombreUsuario: string;
  debeCambiarClave: boolean;
  alCambiarRol: (nuevoRol: CodigoRol) => void;
  alNavegar: (nuevaRuta: string) => void;
  alCerrarSesion?: () => void;
  /** Cantidad de alertas académicas de quien inició sesión (campana del encabezado). */
  cantidadAlertas?: number;
  alAbrirAlertas?: () => void;
  /** Contador rojo junto a un módulo del menú (id del módulo → cantidad). */
  contadoresMenu?: Readonly<Record<string, number>>;
  /** Operaciones pendientes guardadas localmente para sincronizar al recuperar conexión. */
  cambiosPendientes?: ReadonlyArray<CambioEnCola>;
  alDescartarCambio?: (operationId: string) => void;
  children: ReactNode;
}

function IconoModulo({ idModulo, className = 'h-[18px] w-[18px] shrink-0' }: Readonly<{ idModulo: string; className?: string }>) {
  const props = { className, 'aria-hidden': true } as const;
  switch (idModulo) {
    case 'panel-general':
      return <Home {...props} />;
    case 'tablero-administrador':
      return <TrendingUp {...props} />;
    case 'configuracion-academica':
      return <CalendarCog {...props} />;
    case 'personal-docente':
      return <Users {...props} />;
    case 'matriculas':
    case 'vista-representante':
      return <UserCheck {...props} />;
    case 'importacion-nominas':
      return <FileSpreadsheet {...props} />;
    case 'importador-calificaciones':
      return <FileUp {...props} />;
    case 'planificaciones-erca':
      return <BookOpen {...props} />;
    case 'calificaciones-asistencia':
    case 'seguimiento-estudiantil':
      return <ClipboardCheck {...props} />;
    case 'horario-estudiante':
      return <CalendarClock {...props} />;
    case 'asistencia-materia':
      return <CalendarCheck {...props} />;
    case 'comportamiento-estudiantil':
      return <HeartHandshake {...props} />;
    case 'tareas-evaluaciones':
      return <FileText {...props} />;
    case 'calificar-tareas':
      return <PenLine {...props} />;
    case 'hoja-estandares':
      return <BarChart3 {...props} />;
    case 'valoracion-logros':
      return <Award {...props} />;
    case 'avisos-notificaciones':
      return <Bell {...props} />;
    case 'consentimiento-representante':
      return <ShieldCheck {...props} />;
    case 'contactos-representante':
      return <UserCheck {...props} />;
    case 'parametros-colegio':
      return <SlidersHorizontal {...props} />;
    default:
      return <ShieldCheck {...props} />;
  }
}

/** "rosa.prueba" → "Rosa Prueba" (el token solo trae el nombre de usuario). */
export function nombreVisible(nombreUsuario: string): string {
  return nombreUsuario
    .split(/[._]/)
    .filter(Boolean)
    .map((parte) => parte.charAt(0).toUpperCase() + parte.slice(1).replace(/\d+$/, ''))
    .join(' ');
}

function iniciales(nombreUsuario: string): string {
  return nombreVisible(nombreUsuario)
    .split(' ')
    .slice(0, 2)
    .map((parte) => parte.charAt(0))
    .join('');
}

function fechaDeHoy(): string {
  const texto = new Intl.DateTimeFormat('es-EC', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Módulos visibles en la barra inferior del celular. Con más de cinco, se muestran cuatro y un botón «Más». */
const MAXIMO_BARRA_MOVIL = 4;

/** Lo que más usa cada rol, en el orden de la barra. Lo demás queda en «Más». */
const FAVORITOS_BARRA: Readonly<Record<string, readonly string[]>> = {
  ADMIN: ['panel-general', 'tablero-administrador', 'planificaciones-erca', 'envio-avisos'],
  SECRETARIA: ['panel-general', 'matriculas', 'envio-avisos', 'contactos-representante'],
  DOCENTE: ['panel-general', 'calificaciones-asistencia', 'asistencia-materia', 'tareas-evaluaciones'],
  ESTUDIANTE: ['panel-general', 'tareas-evaluaciones', 'seguimiento-estudiantil', 'horario-estudiante'],
  REPRESENTANTE: ['panel-general', 'seguimiento-estudiantil', 'vista-representante', 'avisos-notificaciones'],
};

/** Nombres que caben en una pestaña del celular. */
const ETIQUETA_BARRA: Readonly<Record<string, string>> = {
  'tablero-administrador': 'Tablero',
  'planificaciones-erca': 'Planes',
  'envio-avisos': 'Envíos',
  'contactos-representante': 'Contactos',
  matriculas: 'Matrícula',
  'calificaciones-asistencia': 'Notas',
  'asistencia-materia': 'Asistencia',
  'tareas-evaluaciones': 'Tareas',
  'seguimiento-estudiantil': 'Seguimiento',
  'horario-estudiante': 'Horario',
  'vista-representante': 'Mis hijos',
  'avisos-notificaciones': 'Avisos',
};

interface ElementoBarra {
  clave: string;
  etiqueta: string;
  activo: boolean;
  contador: number;
}

function barraMovil(
  modulos: readonly DefinicionModuloNavegacion[],
  rutaActiva: string,
  contadores: Readonly<Record<string, number>>,
  rol: string,
): ElementoBarra[] {
  const favoritos = FAVORITOS_BARRA[rol] ?? [];
  const posicion = (id: string): number => {
    const indice = favoritos.indexOf(id);
    return indice === -1 ? favoritos.length : indice;
  };
  // Orden estable: primero los favoritos del rol y después el resto como en el menú
  const ordenados = [...modulos].sort((a, b) => posicion(a.id) - posicion(b.id));
  const visibles = ordenados.length > MAXIMO_BARRA_MOVIL + 1 ? ordenados.slice(0, MAXIMO_BARRA_MOVIL) : ordenados;
  const elementos: ElementoBarra[] = visibles.map((modulo) => ({
    clave: modulo.id,
    etiqueta: ETIQUETA_BARRA[modulo.id] ?? modulo.etiqueta,
    activo: modulo.ruta === rutaActiva,
    contador: contadores[modulo.id] ?? 0,
  }));
  if (visibles.length < modulos.length) {
    // Si el módulo activo está escondido en «Más», la píldora queda sobre «Más»
    const contadorOcultos = ordenados.slice(visibles.length).reduce((total, modulo) => total + (contadores[modulo.id] ?? 0), 0);
    elementos.push({ clave: 'mas', etiqueta: 'Más', activo: !elementos.some((e) => e.activo), contador: contadorOcultos });
  }
  return elementos;
}

export function LayoutPwa({
  rolActivo,
  rolesAsignados = ORDEN_ROLES,
  rutaActiva,
  enLinea,
  nombreUsuario,
  debeCambiarClave,
  alCambiarRol,
  alNavegar,
  alCerrarSesion,
  cantidadAlertas = 0,
  alAbrirAlertas,
  contadoresMenu = {},
  cambiosPendientes,
  alDescartarCambio,
  children,
}: Readonly<PropiedadesLayoutPwa>) {
  const [menuMovilAbierto, setMenuMovilAbierto] = useState<boolean>(false);
  const rolesDisponibles = normalizarRolesAsignados(rolesAsignados);
  const modulosDelRol = obtenerModulosPorRol(rolActivo);
  const moduloActual = modulosDelRol.find((m) => m.ruta === rutaActiva);

  useEffect(() => {
    // Cierra el menú del celular con Escape
    const alPresionarTecla = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') {
        setMenuMovilAbierto(false);
      }
    };
    window.addEventListener('keydown', alPresionarTecla);
    return () => window.removeEventListener('keydown', alPresionarTecla);
  }, []);

  const manejarSeleccionRuta = (modulo: DefinicionModuloNavegacion) => {
    alNavegar(modulo.ruta);
    setMenuMovilAbierto(false);
  };

  // Barra inferior del celular: hasta cuatro módulos y, si hay más, un botón «Más» que abre el menú completo
  const elementosBarra = barraMovil(modulosDelRol, rutaActiva, contadoresMenu, rolActivo);
  const indiceActivo = Math.max(
    0,
    elementosBarra.findIndex((elemento) => elemento.activo),
  );

  return (
    <div className="min-h-screen bg-surface text-slate-800">
      {/* Fondo para cerrar el menú en celulares */}
      {menuMovilAbierto && (
        <button
          type="button"
          aria-label="Cerrar menú"
          onClick={() => setMenuMovilAbierto(false)}
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
        />
      )}

      <aside
        aria-label="Menú principal"
        data-testid="menu-lateral-rol"
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-ink text-slate-300 transition-transform duration-200 lg:translate-x-0 ${
          menuMovilAbierto ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between gap-3 px-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent">
              <GraduationCap className="h-5 w-5 text-white" aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <p className="text-[15px] font-semibold text-white">AulaConecta</p>
              <p className="text-xs text-slate-400">U. E. “Andoas”</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setMenuMovilAbierto(false)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-white/5 hover:text-white lg:hidden cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Módulos habilitados" className="flex-1 overflow-y-auto px-3 py-4">
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Menú</p>
          <ul className="space-y-0.5">
            {modulosDelRol.map((modulo) => {
              const seleccionado = modulo.ruta === rutaActiva;
              return (
                <li key={modulo.id}>
                  <button
                    type="button"
                    data-testid={`nav-item-${modulo.id}`}
                    aria-current={seleccionado ? 'page' : undefined}
                    onClick={() => manejarSeleccionRuta(modulo)}
                    className={`group relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-[background-color,color,transform] duration-200 ease-expo active:scale-[0.97] cursor-pointer ${
                      seleccionado ? 'bg-white/[0.08] text-white' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                    }`}
                  >
                    {seleccionado && <span aria-hidden="true" className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-indigo-400" />}
                    <IconoModulo idModulo={modulo.id} className={`h-[18px] w-[18px] shrink-0 ${seleccionado ? 'text-indigo-300' : ''}`} />
                    <span className="truncate">{modulo.etiqueta}</span>
                    {(contadoresMenu[modulo.id] ?? 0) > 0 && (
                      <span
                        data-testid={`contador-menu-${modulo.id}`}
                        className="ml-auto flex min-w-[22px] items-center justify-center rounded-full bg-rose-500 px-1.5 text-xs font-semibold leading-[22px] text-white"
                      >
                        {contadoresMenu[modulo.id]}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="border-t border-ink-line p-3">
          <div className="flex items-center gap-3 rounded-lg px-2 py-2">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-sm font-semibold text-indigo-200 ring-1 ring-indigo-400/30"
            >
              {iniciales(nombreUsuario)}
            </span>
            <div className="min-w-0 flex-1">
              <p data-testid="usuario-sesion-activa" className="truncate text-sm font-medium text-white">
                {nombreVisible(nombreUsuario)}
              </p>
              {rolesDisponibles.length > 1 ? (
                <label className="block">
                  <span className="sr-only">Cambiar de rol</span>
                  <select
                    data-testid="selector-rol"
                    value={rolActivo}
                    onChange={(e) => alCambiarRol(e.target.value as CodigoRol)}
                    className="-ml-1 w-full cursor-pointer truncate rounded bg-transparent px-1 py-0.5 text-xs text-slate-400 hover:text-slate-200 focus:outline-none"
                  >
                    {rolesDisponibles.map((codigo) => (
                      <option key={codigo} value={codigo} className="text-slate-900">
                        {METADATOS_ROLES[codigo].etiqueta}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="truncate text-xs text-slate-400">{METADATOS_ROLES[rolActivo].etiqueta}</p>
              )}
            </div>
          </div>
          {alCerrarSesion && (
            <button
              type="button"
              data-testid="boton-cerrar-sesion"
              onClick={alCerrarSesion}
              className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-400 transition-[background-color,color,transform] duration-200 ease-expo hover:bg-white/[0.04] hover:text-white active:scale-[0.97] cursor-pointer"
            >
              <LogOut className="h-[18px] w-[18px]" aria-hidden="true" />
              Cerrar sesión
            </button>
          )}
        </div>
      </aside>

      <div className="lg:pl-72">
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
            <button
              type="button"
              aria-label="Abrir menú"
              aria-expanded={menuMovilAbierto}
              onClick={() => setMenuMovilAbierto(true)}
              className="-ml-1 flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="min-w-0 flex-1">
              <h1 className="truncate text-[17px] font-semibold text-slate-900">{moduloActual?.etiqueta ?? 'Inicio'}</h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block">{fechaDeHoy()}</p>
            </div>

            <IndicadorConexionCola
              enLinea={enLinea}
              cambiosPendientes={cambiosPendientes}
              alDescartarCambio={alDescartarCambio}
            />

            {debeCambiarClave && (
              <span className="hidden rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800 sm:inline">Clave temporal</span>
            )}

            {alAbrirAlertas && (
              <button
                type="button"
                data-testid="boton-alertas"
                aria-label={cantidadAlertas > 0 ? `Alertas académicas: ${cantidadAlertas}` : 'Alertas académicas'}
                onClick={alAbrirAlertas}
                className="relative flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <Bell className={`h-5 w-5 ${cantidadAlertas > 0 ? 'text-rose-600' : ''}`} aria-hidden="true" />
                {cantidadAlertas > 0 && (
                  <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-[18px] w-[18px] animate-ping rounded-full bg-rose-500/60 motion-reduce:hidden" />
                )}
                {cantidadAlertas > 0 && (
                  <span className="absolute right-1.5 top-1.5 flex min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-semibold leading-[18px] text-white ring-2 ring-white">
                    {cantidadAlertas}
                  </span>
                )}
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 pb-28 sm:px-6 lg:px-8 lg:pb-8 lg:py-8">
          {/* Cada sección entra con una subida suave al cambiar de ruta; con reducción de movimiento solo se desvanece */}
          <div key={rutaActiva} className="motion-safe:animate-entrada-suave motion-reduce:animate-fundido">
            {children}
          </div>
        </main>
      </div>

      {/* Barra inferior del celular: la píldora se desliza hasta la pestaña activa */}
      <nav
        aria-label="Navegación principal"
        data-testid="barra-navegacion-movil"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <div className="relative mx-auto grid h-16 max-w-md px-2" style={{ gridTemplateColumns: `repeat(${elementosBarra.length}, minmax(0, 1fr))` }}>
          <span
            aria-hidden="true"
            data-testid="pildora-navegacion-movil"
            className="pointer-events-none absolute inset-y-2 left-2 rounded-2xl bg-indigo-50 transition-transform duration-500 ease-expo motion-reduce:transition-none"
            style={{ width: `calc((100% - 1rem) / ${elementosBarra.length})`, transform: `translateX(${indiceActivo * 100}%)` }}
          />
          {elementosBarra.map((elemento) => (
            <button
              key={elemento.clave}
              type="button"
              data-testid={`nav-movil-${elemento.clave}`}
              aria-current={elemento.activo ? 'page' : undefined}
              onClick={() => {
                if (elemento.clave === 'mas') {
                  setMenuMovilAbierto(true);
                  return;
                }
                const modulo = modulosDelRol.find((m) => m.id === elemento.clave);
                if (modulo) {
                  manejarSeleccionRuta(modulo);
                }
              }}
              className={`relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-medium transition-colors duration-200 active:scale-[0.94] cursor-pointer ${
                elemento.activo ? 'text-indigo-700' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span className="relative">
                {elemento.clave === 'mas' ? (
                  <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <IconoModulo idModulo={elemento.clave} className="h-5 w-5 shrink-0" />
                )}
                {elemento.contador > 0 && (
                  <span
                    data-testid={`contador-movil-${elemento.clave}`}
                    className="absolute -right-2.5 -top-1.5 flex min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-[18px] text-white ring-2 ring-white"
                  >
                    {elemento.contador}
                  </span>
                )}
              </span>
              <span className="max-w-full truncate px-1">{elemento.etiqueta}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
