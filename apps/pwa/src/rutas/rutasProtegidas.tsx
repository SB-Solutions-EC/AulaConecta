import type { ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { CodigoRol, RespuestaTokenAcceso } from '../api/clienteHttp';
import type { MotivoCierreSesion } from '../api/autenticacionApi';
import { PantallaCambioClaveInicial } from '../componentes/PantallaCambioClaveInicial';
import { PantallaInicioSesion } from '../componentes/PantallaInicioSesion';

export interface DefinicionModuloNavegacion {
  id: string;
  ruta: string;
  etiqueta: string;
  descripcion: string;
  rolesPermitidos: CodigoRol[];
  sprintObjetivo: string;
}

export interface MetadatosRol {
  codigo: CodigoRol;
  etiqueta: string;
  resumen: string;
}

export const METADATOS_ROLES: Record<CodigoRol, MetadatosRol> = {
  ADMIN: {
    codigo: 'ADMIN',
    etiqueta: 'Vicerrectorado',
    resumen:
      'Supervisa el año lectivo, revisa las planificaciones y sigue el rendimiento de todo el colegio.',
  },
  SECRETARIA: {
    codigo: 'SECRETARIA',
    etiqueta: 'Secretaría',
    resumen:
      'Matricula estudiantes, registra a sus representantes y administra las cuentas del personal.',
  },
  DOCENTE: {
    codigo: 'DOCENTE',
    etiqueta: 'Docente',
    resumen:
      'Tus materias, planificaciones, libreta de calificaciones, asistencia y tareas.',
  },
  ESTUDIANTE: {
    codigo: 'ESTUDIANTE',
    etiqueta: 'Estudiante',
    resumen:
      'Tus notas, tareas, horario y asistencia de cada materia.',
  },
  REPRESENTANTE: {
    codigo: 'REPRESENTANTE',
    etiqueta: 'Representante',
    resumen:
      'Las notas, la asistencia y los avisos de tus representados.',
  },
};

export const ORDEN_ROLES: CodigoRol[] = [
  'ADMIN',
  'SECRETARIA',
  'DOCENTE',
  'ESTUDIANTE',
  'REPRESENTANTE',
];

export const CATALOGO_MODULOS: DefinicionModuloNavegacion[] = [
  {
    id: 'panel-general',
    ruta: '/panel',
    etiqueta: 'Inicio',
    descripcion:
      'Resumen operativo por rol y estado en tiempo real de los microservicios a través del API Gateway.',
    rolesPermitidos: [
      'ADMIN',
      'SECRETARIA',
      'DOCENTE',
      'ESTUDIANTE',
      'REPRESENTANTE',
    ],
    sprintObjetivo: 'Sprint 3–6',
  },
  {
    id: 'tablero-administrador',
    ruta: '/tablero-administrador',
    etiqueta: 'Tablero del Administrador',
    descripcion:
      'Promedios por curso, estudiantes en riesgo y planificaciones pendientes de revisión.',
    rolesPermitidos: ['ADMIN'],
    sprintObjetivo: 'Sprint 6',
  },
  {
    id: 'configuracion-academica',
    ruta: '/configuracion-academica',
    etiqueta: 'Configuración académica',
    descripcion:
      'Año lectivo, trimestres, cursos, paralelos y materias.',
    rolesPermitidos: ['ADMIN'],
    sprintObjetivo: 'Sprint 4',
  },
  {
    id: 'personal-docente',
    ruta: '/docentes',
    etiqueta: 'Docentes',
    descripcion:
      'Registra docentes, entrega sus claves temporales y asigna sus materias.',
    rolesPermitidos: ['ADMIN', 'SECRETARIA'],
    sprintObjetivo: 'Sprint 4',
  },
  {
    id: 'matriculas',
    ruta: '/matriculas',
    etiqueta: 'Matrícula y representantes',
    descripcion:
      'Matricula estudiantes y registra a su representante y la autorización de avisos.',
    rolesPermitidos: ['ADMIN', 'SECRETARIA'],
    sprintObjetivo: 'Sprint 4',
  },
  {
    id: 'importacion-nominas',
    ruta: '/importacion',
    etiqueta: 'Importación de nóminas',
    descripcion:
      'Carga la nómina de un curso desde Excel y revisa los errores antes de guardar.',
    rolesPermitidos: ['ADMIN', 'SECRETARIA'],
    sprintObjetivo: 'Sprint 4',
  },
  {
    id: 'planificaciones-erca',
    ruta: '/planificaciones',
    etiqueta: 'Planificación ERCA',
    descripcion:
      'Elabora tu planificación, envíala a revisión y atiende las observaciones.',
    rolesPermitidos: ['ADMIN', 'DOCENTE'],
    sprintObjetivo: 'Sprint 7',
  },
  {
    id: 'calificaciones-asistencia',
    ruta: '/calificaciones',
    etiqueta: 'Libreta de calificaciones',
    descripcion:
      'Registra los aportes, el proyecto y el examen; la nota final se calcula sola.',
    rolesPermitidos: ['DOCENTE'],
    sprintObjetivo: 'Sprint 5',
  },
  {
    id: 'importador-calificaciones',
    ruta: '/importar-calificaciones',
    etiqueta: 'Importar calificaciones',
    descripcion:
      'Carga las notas desde Excel con vista previa antes de guardarlas.',
    rolesPermitidos: ['ADMIN', 'DOCENTE'],
    sprintObjetivo: 'Sprint 6',
  },
  {
    id: 'asistencia-materia',
    ruta: '/asistencia',
    etiqueta: 'Asistencia por materia',
    descripcion:
      'Toma la asistencia de la clase en segundos, también desde el celular.',
    rolesPermitidos: ['DOCENTE'],
    sprintObjetivo: 'Sprint 5',
  },
  {
    id: 'comportamiento-estudiantil',
    ruta: '/comportamiento',
    etiqueta: 'Comportamiento',
    descripcion:
      'Evalúa los indicadores de comportamiento de cada trimestre.',
    rolesPermitidos: ['DOCENTE'],
    sprintObjetivo: 'Sprint 5',
  },
  {
    id: 'tareas-evaluaciones',
    ruta: '/tareas',
    etiqueta: 'Tareas, pruebas y proyectos',
    descripcion:
      'Tareas, pruebas y proyectos con su fecha de entrega, su nota y la retroalimentación del docente.',
    rolesPermitidos: ['DOCENTE', 'ESTUDIANTE'],
    sprintObjetivo: 'Sprint 5',
  },
  {
    id: 'calificar-tareas',
    ruta: '/calificar-tareas',
    etiqueta: 'Actividades y notas',
    descripcion: 'Crea tareas, pruebas y proyectos y registra la nota y la retroalimentación de cada estudiante en tus tareas, pruebas y proyectos.',
    rolesPermitidos: ['DOCENTE'],
    sprintObjetivo: 'Sprint 5',
  },
  {
    id: 'hoja-estandares',
    ruta: '/estandares',
    etiqueta: 'Hoja de estándares',
    descripcion:
      'Cuántos estudiantes dominan, alcanzan o están próximos a alcanzar los aprendizajes.',
    rolesPermitidos: ['ADMIN', 'DOCENTE'],
    sprintObjetivo: 'Sprint 6',
  },
  {
    id: 'valoracion-logros',
    ruta: '/valoracion-logros',
    etiqueta: 'Valoración de logros',
    descripcion:
      'Resumen del trimestre por curso: promedio, refuerzo y estudiantes en riesgo.',
    rolesPermitidos: ['ADMIN', 'DOCENTE'],
    sprintObjetivo: 'Sprint 6',
  },
  {
    id: 'seguimiento-estudiantil',
    ruta: '/seguimiento',
    etiqueta: 'Mi tablero',
    descripcion:
      'Tu promedio, tus alertas y lo que tienes pendiente.',
    rolesPermitidos: ['ESTUDIANTE', 'REPRESENTANTE'],
    sprintObjetivo: 'Sprint 6',
  },
  {
    id: 'horario-estudiante',
    ruta: '/horario',
    etiqueta: 'Horario',
    descripcion: 'Tu horario semanal de clases, de lunes a viernes.',
    rolesPermitidos: ['ESTUDIANTE'],
    sprintObjetivo: 'Sprint 6',
  },
  {
    id: 'vista-representante',
    ruta: '/representante',
    etiqueta: 'Mis representados',
    descripcion:
      'Notas, asistencia y alertas de cada uno de tus representados.',
    rolesPermitidos: ['REPRESENTANTE'],
    sprintObjetivo: 'Sprint 6',
  },
  {
    id: 'consentimiento-representante',
    ruta: '/consentimiento',
    etiqueta: 'Consentimiento de avisos',
    descripcion:
      'Registra tu número de WhatsApp, autoriza avisos académicos o date de baja en cualquier momento.',
    rolesPermitidos: ['ADMIN', 'SECRETARIA', 'REPRESENTANTE'],
    sprintObjetivo: 'Sprint 8',
  },
  {
    id: 'contactos-representante',
    ruta: '/contactos',
    etiqueta: 'Contactos de WhatsApp',
    descripcion:
      'Registra números de WhatsApp verificados y revisa las plantillas oficiales de avisos.',
    rolesPermitidos: ['ADMIN', 'SECRETARIA', 'REPRESENTANTE'],
    sprintObjetivo: 'Sprint 8',
  },
  {
    id: 'envio-avisos',
    ruta: '/envio-avisos',
    etiqueta: 'Envío de avisos',
    descripcion:
      'Revisa los avisos pendientes a representantes y envíalos por WhatsApp desde el número de la institución.',
    rolesPermitidos: ['ADMIN', 'SECRETARIA'],
    sprintObjetivo: 'Sprint 8',
  },
  {
    id: 'avisos-notificaciones',
    ruta: '/avisos',
    etiqueta: 'Avisos y notificaciones',
    descripcion:
      'Historial de notificaciones enviadas por Web Push y WhatsApp sobre tareas, notas e inasistencias.',
    rolesPermitidos: ['ADMIN', 'DOCENTE', 'REPRESENTANTE'],
    sprintObjetivo: 'Sprint 8',
  },
  {
    id: 'auditoria-seguridad',
    ruta: '/auditoria',
    etiqueta: 'Auditoría de accesos',
    descripcion:
      'Bitácora inmutable de inicios de sesión, bloqueos temporales, cambios de clave y asignación de roles.',
    rolesPermitidos: ['ADMIN'],
    sprintObjetivo: 'Sprint 4',
  },
  {
    id: 'parametros-colegio',
    ruta: '/parametros',
    etiqueta: 'Parámetros del colegio',
    descripcion:
      'Ponderaciones de las notas, escalas y textos oficiales del colegio.',
    rolesPermitidos: ['ADMIN'],
    sprintObjetivo: 'Sprint 5',
  },
];

/** Módulos del catálogo que todavía no tienen pantalla: no se muestran en el menú. */
export const MODULOS_SIN_PANTALLA = new Set(['auditoria-seguridad']);

export function obtenerModulosPorRol(
  rol: CodigoRol,
): DefinicionModuloNavegacion[] {
  return CATALOGO_MODULOS.filter(
    (modulo) => modulo.rolesPermitidos.includes(rol) && !MODULOS_SIN_PANTALLA.has(modulo.id),
  );
}

export function buscarModuloPorRuta(
  ruta: string,
): DefinicionModuloNavegacion | undefined {
  return CATALOGO_MODULOS.find((modulo) => modulo.ruta === ruta);
}

export function tienePermisoRuta(rolActivo: CodigoRol, ruta: string): boolean {
  const modulo = buscarModuloPorRuta(ruta);
  if (!modulo) {
    return false;
  }
  return modulo.rolesPermitidos.includes(rolActivo);
}

export interface PropiedadesRutaProtegida {
  autenticado: boolean;
  debeCambiarClave: boolean;
  rolActivo: CodigoRol;
  rolesPermitidos: CodigoRol[];
  tituloModulo: string;
  nombreUsuario?: string;
  motivoCierreSesion?: MotivoCierreSesion;
  alAutenticarSesion?: (respuesta: RespuestaTokenAcceso) => void;
  alSolicitarInicioSesion?: () => void;
  alCompletarCambioClave?: (respuesta?: RespuestaTokenAcceso) => void;
  alVolverAlPanel?: () => void;
  children: ReactNode;
}

export function RutaProtegida({
  autenticado,
  debeCambiarClave,
  rolActivo,
  rolesPermitidos,
  tituloModulo,
  nombreUsuario = '',
  motivoCierreSesion = null,
  alAutenticarSesion,
  alSolicitarInicioSesion,
  alCompletarCambioClave,
  alVolverAlPanel,
  children,
}: Readonly<PropiedadesRutaProtegida>) {
  if (!autenticado) {
    return (
      <div data-testid="vista-no-autenticado" className="space-y-4">
        <PantallaInicioSesion
          nombreUsuarioInicial={nombreUsuario}
          motivoCierreSesion={motivoCierreSesion}
          alAutenticarExitosamente={(respuesta) => {
            alAutenticarSesion?.(respuesta);
          }}
          alVolverAlPanel={alSolicitarInicioSesion}
        />
      </div>
    );
  }

  if (debeCambiarClave) {
    return (
      <PantallaCambioClaveInicial
        nombreUsuario={nombreUsuario}
        tituloModuloBloqueado={tituloModulo}
        alCambiarClaveExitosamente={(respuesta) => {
          alCompletarCambioClave?.(respuesta);
        }}
      />
    );
  }

  if (!rolesPermitidos.includes(rolActivo)) {
    const metadatosRolActual = METADATOS_ROLES[rolActivo];
    const etiquetasAutorizadas = rolesPermitidos
      .map((codigo) => METADATOS_ROLES[codigo].etiqueta)
      .join(', ');

    return (
      <section
        aria-label="Acceso restringido por rol"
        data-testid="vista-acceso-denegado"
        className="bg-white rounded-2xl p-6 sm:p-8 shadow-sm border border-rose-200 max-w-xl mx-auto space-y-4"
      >
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-rose-700">
              Acceso restringido
            </span>
            <h2 className="font-display text-lg sm:text-xl font-bold text-primary">
              Sin permisos para {tituloModulo}
            </h2>
          </div>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          Con el rol <strong>{metadatosRolActual.etiqueta}</strong> no puedes
          abrir esta sección. Está disponible para: <strong>{etiquetasAutorizadas}</strong>.
        </p>
        {alVolverAlPanel && (
          <div className="pt-2">
            <button
              type="button"
              onClick={alVolverAlPanel}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Volver al inicio
            </button>
          </div>
        )}
      </section>
    );
  }

  return <>{children}</>;
}
