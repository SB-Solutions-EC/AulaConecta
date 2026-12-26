import { calificarTareasApi, type AsignacionDocente, type CalificarTareasApi } from '../api/calificarTareasApi';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FilePlus2,
  Info,
  Lock,
  Save,
  ShieldAlert,
} from 'lucide-react';
import {
  servicioAcademicoConfigApi,
  type Curso,
  type Materia,
  type ServicioAcademicoConfigApi,
} from '../api/academicoConfigApi';
import { ErrorHttpApi, type CodigoRol } from '../api/clienteHttp';
import {
  servicioPlanificacionesApi,
  type DatosInformativosPlanificacion,
  type EstadoPlanificacion,
  type EventoHistorialPlanificacion,
  type FormatoExportacionPlanificacion,
  type ObservacionPlanificacion,
  type Planificacion,
  type SemanaPlanificacion,
  type ServicioPlanificacionesApi,
} from '../api/planificacionesApi';
import {
  BandejaRevisionPlanificaciones,
  extraerCamposConObservacionesPendientes,
} from './BandejaRevisionPlanificaciones';
import {
  FlujoEstadosPlanificacion,
  validarListaParaRevision,
} from './FlujoEstadosPlanificacion';
import { PanelExportacionPlanificacion } from './PanelExportacionPlanificacion';
import { PanelHistorialPlanificacion } from './PanelHistorialPlanificacion';
import { VistaCalendarioPlanificacion } from './VistaCalendarioPlanificacion';
import {
  TablaSemanasErca,
  crearSemanaErcaVacia,
  validarSemanasErca,
} from './TablaSemanasErca';

export type EstadoAutoguardado =
  | 'INACTIVO'
  | 'PENDIENTE'
  | 'GUARDANDO'
  | 'GUARDADO'
  | 'ERROR';

export interface ValoresFormularioPlanificacionParte1 {
  cursoId: string;
  materiaId: string;
  trimestre: 1 | 2 | 3;
  unidad: string;
  titulo: string;
  fechaInicio: string;
  fechaFin: string;
  objetivoAprendizaje: string;
  ejesTransversales: string;
  estandarAprendizaje: string;
  adaptacionesDua: string;
}

export interface PropiedadesPantallaPlanificacion {
  rolActivo?: CodigoRol;
  nombreDocente?: string;
  planificacionesIniciales?: ReadonlyArray<Planificacion>;
  omitirCargaRemota?: boolean;
  intervaloAutoguardadoMs?: number;
  servicioPlanificaciones?: Pick<
    ServicioPlanificacionesApi,
    'listarPlanificaciones' | 'crearPlanificacion' | 'actualizarPlanificacion'
  > &
    Partial<
      Pick<
        ServicioPlanificacionesApi,
        | 'cambiarEstadoPlanificacion'
        | 'crearObservacionPlanificacion'
        | 'listarHistorialPlanificacion'
        | 'exportarPlanificacion'
      >
    >;
  servicioAcademico?: Pick<
    ServicioAcademicoConfigApi,
    'listarCursos' | 'listarMaterias'
  >;
  /** Asignaciones del docente (materia + curso): de aquí sale el asignacionId real de cada planificación. */
  servicioAsignaciones?: Pick<CalificarTareasApi, 'asignaciones'>;
}

const CURSOS_DEMO: ReadonlyArray<Curso> = [
  {
    id: 'demo-curso-1',
    anioLectivoId: 'demo-anio-1',
    nivel: '8vo EGB',
    paralelo: 'A',
    version: 1,
  },
  {
    id: 'demo-curso-2',
    anioLectivoId: 'demo-anio-1',
    nivel: '9no EGB',
    paralelo: 'B',
    version: 1,
  },
];

const MATERIAS_DEMO: ReadonlyArray<Materia> = [
  {
    id: 'demo-mat-1',
    codigo: 'MAT',
    nombre: 'Matemática',
    area: 'Ciencias Exactas',
    version: 1,
  },
  {
    id: 'demo-mat-2',
    codigo: 'LEN',
    nombre: 'Lengua y Literatura',
    area: 'Comunicación',
    version: 1,
  },
];

const PLANIFICACIONES_DEMO: ReadonlyArray<Planificacion> = [
  {
    id: 'plan-demo-1',
    asignacionId: 'demo-curso-1-demo-mat-1',
    unidad: 1,
    titulo: 'Números enteros y ecuaciones de primer grado',
    estado: 'BORRADOR',
    datosInformativos: {
      cursoNombre: '8vo EGB A',
      materiaNombre: 'Matemática',
      docenteNombre: 'Docente titular',
      trimestre: 1,
      fechaInicio: '2026-09-07',
      fechaFin: '2026-10-16',
      objetivoAprendizaje:
        'Resolver problemas cotidianos mediante operaciones con números enteros y ecuaciones lineales simples.',
      ejesTransversales: 'Razonamiento lógico y cultura de paz',
      estandarAprendizaje: 'E.M.4.1. Emplea relaciones de orden y propiedades.',
      adaptacionesDua:
        'Material concreto de apoyo visual y consignas segmentadas.',
    },
    semanas: [
      {
        id: 'sem-demo-1',
        planificacionId: 'plan-demo-1',
        numero: 1,
        inicio: '2026-09-07',
        fin: '2026-09-11',
        contenido: {
          destrezas: 'M.4.1.10. Resolver ecuaciones de primer grado con una incógnita.',
          experiencia: 'Balanza interactiva con pesos equivalentes en aula.',
          reflexion: '¿Cómo mantener el equilibrio al operar en ambos lados?',
          conceptualizacion: 'Propiedades de igualdad y despeje algebraico.',
          aplicacion: 'Resolución guiada de 6 problemas cotidianos en parejas.',
          recursos: 'Balanza manipulativa y guía impresa',
          indicadoresEvaluacion: 'Despeja ecuaciones lineales verificando la solución.',
        },
        version: 1,
      },
    ],
    version: 1,
  },
  {
    id: 'plan-demo-2',
    asignacionId: 'demo-curso-1-demo-mat-2',
    unidad: 2,
    titulo: 'Comprensión crítica de textos expositivos',
    estado: 'APROBADA',
    datosInformativos: {
      cursoNombre: '8vo EGB A',
      materiaNombre: 'Lengua y Literatura',
      docenteNombre: 'Docente titular',
      trimestre: 1,
      fechaInicio: '2026-10-19',
      fechaFin: '2026-11-27',
      objetivoAprendizaje:
        'Analizar la estructura argumentativa y las ideas principales en textos divulgativos.',
      ejesTransversales: 'Comunicación asertiva e interculturalidad',
      estandarAprendizaje: 'E.LL.4.5. Comprende textos no literarios.',
      adaptacionesDua: 'Lectura compartida y organizadores gráficos previos.',
    },
    version: 2,
  },
  {
    id: 'plan-demo-3',
    asignacionId: 'demo-curso-2-demo-mat-1',
    unidad: 3,
    titulo: 'Sistemas de ecuaciones e inecuaciones',
    estado: 'EN_REVISION',
    datosInformativos: {
      cursoNombre: '9no EGB B',
      materiaNombre: 'Matemática',
      docenteNombre: 'Hugo Arias',
      trimestre: 2,
      fechaInicio: '2026-12-01',
      fechaFin: '2026-12-18',
      objetivoAprendizaje: 'Resolver sistemas 2x2 por igualación y sustitución.',
      ejesTransversales: 'Pensamiento lógico',
      estandarAprendizaje: 'E.M.4.2. Analiza relaciones algebraicas.',
      adaptacionesDua: 'Guía visual paso a paso.',
    },
    enviadaEn: '2026-12-13T14:30:00Z',
    version: 2,
  },
];

const METADATOS_ESTADO: Record<
  EstadoPlanificacion,
  { etiqueta: string; claseBadge: string }
> = {
  BORRADOR: {
    etiqueta: 'Borrador',
    claseBadge: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  EN_REVISION: {
    etiqueta: 'En revisión',
    claseBadge: 'bg-sky-100 text-sky-800 border-sky-200',
  },
  APROBADA: {
    etiqueta: 'Aprobada',
    claseBadge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  CON_OBSERVACIONES: {
    etiqueta: 'Con observaciones',
    claseBadge: 'bg-amber-100 text-amber-800 border-amber-200',
  },
};

/**
 * Indica si la planificación admite cambios según la máquina de estados oficial (RF-10).
 */
export function esPlanificacionEditable(estado: EstadoPlanificacion): boolean {
  return estado === 'BORRADOR' || estado === 'CON_OBSERVACIONES';
}

/**
 * Valida los campos obligatorios y fechas de la Parte 1 de la plantilla microcurricular (RF-09).
 */
export function validarFormularioPlanificacionParte1(
  valores: ValoresFormularioPlanificacionParte1,
): string | null {
  if (valores.titulo.trim().length < 5) {
    return 'El título de la unidad debe tener al menos 5 caracteres.';
  }
  const unidadNum = Number(valores.unidad);
  if (
    !Number.isInteger(unidadNum) ||
    unidadNum < 1 ||
    unidadNum > 12
  ) {
    return 'La unidad didáctica debe ser un número entero entre 1 y 12.';
  }
  if (!valores.fechaInicio || !valores.fechaFin) {
    return 'Indica las fechas de inicio y finalización de la unidad.';
  }
  if (valores.fechaFin < valores.fechaInicio) {
    return 'La fecha de finalización no puede ser anterior a la de inicio.';
  }
  if (!valores.objetivoAprendizaje.trim()) {
    return 'El objetivo de aprendizaje es obligatorio.';
  }
  if (!valores.ejesTransversales.trim()) {
    return 'Los ejes transversales son obligatorios.';
  }
  if (!valores.estandarAprendizaje.trim()) {
    return 'El estándar de aprendizaje ministerial es obligatorio.';
  }
  return null;
}

function crearFormularioVacio(
  cursoId: string,
  materiaId: string,
): ValoresFormularioPlanificacionParte1 {
  return {
    cursoId,
    materiaId,
    trimestre: 1,
    unidad: '1',
    titulo: '',
    fechaInicio: '2026-09-07',
    fechaFin: '2026-10-16',
    objetivoAprendizaje: '',
    ejesTransversales: '',
    estandarAprendizaje: '',
    adaptacionesDua: '',
  };
}

function planificacionAFormulario(
  plan: Planificacion,
  cursoDefecto: string,
  materiaDefecto: string,
): ValoresFormularioPlanificacionParte1 {
  const info = plan.datosInformativos;
  return {
    cursoId:
      typeof info.cursoId === 'string' ? info.cursoId : cursoDefecto,
    materiaId:
      typeof info.materiaId === 'string' ? info.materiaId : materiaDefecto,
    trimestre: info.trimestre ?? 1,
    unidad: String(plan.unidad),
    titulo: plan.titulo,
    fechaInicio: info.fechaInicio ?? '',
    fechaFin: info.fechaFin ?? '',
    objetivoAprendizaje: info.objetivoAprendizaje ?? '',
    ejesTransversales: info.ejesTransversales ?? '',
    estandarAprendizaje: info.estandarAprendizaje ?? '',
    adaptacionesDua: info.adaptacionesDua ?? '',
  };
}

function extraerMensajeError(error: unknown, respaldo: string): string {
  if (error instanceof ErrorHttpApi) {
    if (error.estado === 409) {
      return 'La planificación fue modificada por otro usuario (409). Actualiza antes de guardar.';
    }
    return error.message || `${respaldo} (${error.codigo})`;
  }
  return respaldo;
}

/**
 * Formulario de planificación microcurricular (Parte 1: modelo y plantilla oficial de datos informativos, RF-09).
 */
function obtenerSemanasIniciales(plan: Planificacion): SemanaPlanificacion[] {
  if (plan.semanas && plan.semanas.length > 0) {
    return plan.semanas;
  }
  return [
    crearSemanaErcaVacia(
      1,
      plan.id,
      plan.datosInformativos.fechaInicio || '2026-09-07',
      plan.datosInformativos.fechaFin || '2026-09-11',
    ),
  ];
}

function textoEstadoAutoguardado(
  estado: EstadoAutoguardado,
  hora: string | null,
): string {
  switch (estado) {
    case 'PENDIENTE':
      return 'Cambios sin guardar…';
    case 'GUARDANDO':
      return 'Guardando borrador automáticamente…';
    case 'GUARDADO':
      return hora
        ? `Borrador guardado automáticamente · ${hora}`
        : 'Borrador guardado automáticamente';
    case 'ERROR':
      return 'No se pudo autoguardar el borrador';
    default:
      return '';
  }
}

export function PantallaPlanificacion({
  rolActivo = 'DOCENTE',
  nombreDocente = 'Docente titular',
  planificacionesIniciales = PLANIFICACIONES_DEMO,
  omitirCargaRemota = false,
  intervaloAutoguardadoMs = 1500,
  servicioPlanificaciones = servicioPlanificacionesApi,
  servicioAcademico = servicioAcademicoConfigApi,
  servicioAsignaciones = calificarTareasApi,
}: Readonly<PropiedadesPantallaPlanificacion> = {}) {
  const [asignaciones, setAsignaciones] = useState<ReadonlyArray<AsignacionDocente>>([]);
  const [cursos, setCursos] = useState<ReadonlyArray<Curso>>(CURSOS_DEMO);
  const [materias, setMaterias] =
    useState<ReadonlyArray<Materia>>(MATERIAS_DEMO);
  const [planificaciones, setPlanificaciones] = useState<
    ReadonlyArray<Planificacion>
  // Con carga remota se parte vacío: los datos de ejemplo solo aparecen si el servidor no responde
  >(omitirCargaRemota ? planificacionesIniciales : []);
  const [filtroEstado, setFiltroEstado] = useState<
    'TODAS' | EstadoPlanificacion
  >('TODAS');
  const [vistaActiva, setVistaActiva] = useState<'editor' | 'calendario'>(
    'editor',
  );
  const [planSeleccionadoId, setPlanSeleccionadoId] = useState<string | null>(
    omitirCargaRemota ? planificacionesIniciales[0]?.id ?? null : null,
  );
  const [formulario, setFormulario] =
    useState<ValoresFormularioPlanificacionParte1>(() =>
      planificacionesIniciales[0]
        ? planificacionAFormulario(
            planificacionesIniciales[0],
            CURSOS_DEMO[0].id,
            MATERIAS_DEMO[0].id,
          )
        : crearFormularioVacio(CURSOS_DEMO[0].id, MATERIAS_DEMO[0].id),
    );
  const [semanas, setSemanas] = useState<SemanaPlanificacion[]>(() =>
    planificacionesIniciales[0]
      ? obtenerSemanasIniciales(planificacionesIniciales[0])
      : [crearSemanaErcaVacia(1, 'nueva')],
  );
  const [cambiosPendientes, setCambiosPendientes] = useState<boolean>(false);
  const [estadoAutoguardado, setEstadoAutoguardado] =
    useState<EstadoAutoguardado>('INACTIVO');
  const [horaAutoguardado, setHoraAutoguardado] = useState<string | null>(null);
  const [campoEnfocado, setCampoEnfocado] = useState<string | null>(null);
  const [eventosHistorial, setEventosHistorial] = useState<
    EventoHistorialPlanificacion[]
  >([]);
  const [cargandoHistorial, setCargandoHistorial] = useState<boolean>(false);
  const montadoRef = useRef<boolean>(true);

  const [guardando, setGuardando] = useState<boolean>(false);
  const [modoDemo, setModoDemo] = useState<boolean>(omitirCargaRemota);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [mensajeError, setMensajeError] = useState<string | null>(null);

  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
    };
  }, []);

  const cargarDatos = useCallback(async () => {
    if (omitirCargaRemota) {
      return;
    }

    try {
      const [cursosRemotos, materiasRemotas, asignacionesRemotas] = await Promise.all([
        servicioAcademico.listarCursos().catch(() => [] as Curso[]),
        servicioAcademico.listarMaterias().catch(() => [] as Materia[]),
        rolActivo === 'DOCENTE'
          ? servicioAsignaciones.asignaciones().catch(() => [] as AsignacionDocente[])
          : Promise.resolve([] as AsignacionDocente[]),
      ]);
      const propias = Array.isArray(asignacionesRemotas) ? asignacionesRemotas : [];
      setAsignaciones(propias);
      // El docente solo elige entre las materias y cursos que tiene asignados
      const cursosPropios = propias.length > 0 ? cursosRemotos.filter((c) => propias.some((a) => a.cursoId === c.id)) : cursosRemotos;
      const materiasPropias = propias.length > 0 ? materiasRemotas.filter((m) => propias.some((a) => a.materiaId === m.id)) : materiasRemotas;
      const listaCursos = cursosPropios.length > 0 ? cursosPropios : CURSOS_DEMO;
      const listaMaterias =
        materiasPropias.length > 0 ? materiasPropias : MATERIAS_DEMO;
      setCursos(listaCursos);
      setMaterias(listaMaterias);

      const remotas = await servicioPlanificaciones.listarPlanificaciones();
      if (Array.isArray(remotas)) {
        setPlanificaciones(remotas);
        setModoDemo(false);
        if (remotas.length > 0) {
          setPlanSeleccionadoId(remotas[0].id);
          setFormulario(
            planificacionAFormulario(
              remotas[0],
              listaCursos[0].id,
              listaMaterias[0].id,
            ),
          );
          setSemanas(obtenerSemanasIniciales(remotas[0]));
        } else {
          setPlanSeleccionadoId(null);
          setFormulario(
            crearFormularioVacio(listaCursos[0].id, listaMaterias[0].id),
          );
          setSemanas([crearSemanaErcaVacia(1, 'nueva')]);
        }
        setCambiosPendientes(false);
        setEstadoAutoguardado('INACTIVO');
      } else {
        setPlanificaciones(planificacionesIniciales);
        setPlanSeleccionadoId(planificacionesIniciales[0]?.id ?? null);
        setModoDemo(true);
      }
    } catch (error) {
      if (
        error instanceof ErrorHttpApi &&
        (error.estado === 401 || error.estado === 403)
      ) {
        setMensajeError(error.message);
      } else {
        setPlanificaciones(planificacionesIniciales);
        setPlanSeleccionadoId(planificacionesIniciales[0]?.id ?? null);
        setModoDemo(true);
      }
    }
  }, [
    omitirCargaRemota,
    planificacionesIniciales,
    servicioAcademico,
    servicioPlanificaciones,
    servicioAsignaciones,
    rolActivo,
  ]);

  useEffect(() => {
    cargarDatos().catch(() => undefined);
  }, [cargarDatos]);

  const planSeleccionado = useMemo(
    () => planificaciones.find((p) => p.id === planSeleccionadoId) ?? null,
    [planificaciones, planSeleccionadoId],
  );

  // Solo el docente redacta; el Vicerrectorado revisa y observa, nunca edita el contenido
  const esRevisor = rolActivo !== 'DOCENTE';
  const soloLectura = esRevisor
    ? true
    : planSeleccionado
      ? !esPlanificacionEditable(planSeleccionado.estado)
      : false;
  const docenteResponsable =
    planSeleccionado && typeof planSeleccionado.datosInformativos.docenteNombre === 'string'
      ? planSeleccionado.datosInformativos.docenteNombre
      : nombreDocente;

  const planificacionesFiltradas = useMemo(() => {
    if (filtroEstado === 'TODAS') {
      return planificaciones;
    }
    return planificaciones.filter((p) => p.estado === filtroEstado);
  }, [planificaciones, filtroEstado]);

  const seleccionarPlan = (plan: Planificacion) => {
    setMensajeExito(null);
    setMensajeError(null);
    setCampoEnfocado(null);
    setPlanSeleccionadoId(plan.id);
    setFormulario(
      planificacionAFormulario(
        plan,
        cursos[0]?.id ?? CURSOS_DEMO[0].id,
        materias[0]?.id ?? MATERIAS_DEMO[0].id,
      ),
    );
    setSemanas(obtenerSemanasIniciales(plan));
    setCambiosPendientes(false);
    setEstadoAutoguardado('INACTIVO');
  };

  const iniciarNuevaPlanificacion = () => {
    setMensajeExito(null);
    setMensajeError(null);
    setCampoEnfocado(null);
    setPlanSeleccionadoId(null);
    setFormulario(
      crearFormularioVacio(
        cursos[0]?.id ?? CURSOS_DEMO[0].id,
        materias[0]?.id ?? MATERIAS_DEMO[0].id,
      ),
    );
    setSemanas([crearSemanaErcaVacia(1, 'nueva')]);
    setCambiosPendientes(false);
    setEstadoAutoguardado('INACTIVO');
  };

  const actualizarCampo = <K extends keyof ValoresFormularioPlanificacionParte1>(
    clave: K,
    valor: ValoresFormularioPlanificacionParte1[K],
  ) => {
    setFormulario((previo) => ({ ...previo, [clave]: valor }));
    if (!soloLectura) {
      setCambiosPendientes(true);
      setEstadoAutoguardado('PENDIENTE');
    }
  };

  const manejarCambioSemanas = (nuevasSemanas: SemanaPlanificacion[]) => {
    setSemanas(nuevasSemanas);
    if (!soloLectura) {
      setCambiosPendientes(true);
      setEstadoAutoguardado('PENDIENTE');
    }
  };

  const construirDatosInformativos = useCallback((): DatosInformativosPlanificacion => {
    const cursoObj = cursos.find((c) => c.id === formulario.cursoId);
    const materiaObj = materias.find((m) => m.id === formulario.materiaId);
    return {
      cursoId: formulario.cursoId,
      materiaId: formulario.materiaId,
      cursoNombre: cursoObj
        ? `${cursoObj.nivel} ${cursoObj.paralelo}`
        : formulario.cursoId,
      materiaNombre: materiaObj ? materiaObj.nombre : formulario.materiaId,
      docenteNombre: nombreDocente,
      trimestre: formulario.trimestre,
      fechaInicio: formulario.fechaInicio,
      fechaFin: formulario.fechaFin,
      objetivoAprendizaje: formulario.objetivoAprendizaje.trim(),
      ejesTransversales: formulario.ejesTransversales.trim(),
      estandarAprendizaje: formulario.estandarAprendizaje.trim(),
      adaptacionesDua: formulario.adaptacionesDua.trim(),
    };
  }, [cursos, formulario, materias, nombreDocente]);

  const ejecutarAutoguardado = useCallback(async () => {
    if (
      soloLectura ||
      !cambiosPendientes ||
      guardando ||
      !planSeleccionado ||
      validarFormularioPlanificacionParte1(formulario) !== null ||
      validarSemanasErca(semanas) !== null
    ) {
      return;
    }

    setEstadoAutoguardado('GUARDANDO');
    const datosInformativos = construirDatosInformativos();

    try {
      if (modoDemo) {
        const actualizada: Planificacion = {
          ...planSeleccionado,
          unidad: Number(formulario.unidad),
          titulo: formulario.titulo.trim(),
          datosInformativos,
          semanas,
          version: planSeleccionado.version + 1,
        };
        if (!montadoRef.current) {
          return;
        }
        setPlanificaciones((prev) =>
          prev.map((p) => (p.id === planSeleccionado.id ? actualizada : p)),
        );
      } else {
        const respuesta = await servicioPlanificaciones.actualizarPlanificacion(
          planSeleccionado.id,
          {
            titulo: formulario.titulo.trim(),
            datosInformativos,
            semanas,
            version: planSeleccionado.version,
          },
        );
        if (!montadoRef.current) {
          return;
        }
        setPlanificaciones((prev) =>
          prev.map((p) => (p.id === planSeleccionado.id ? respuesta : p)),
        );
      }

      setCambiosPendientes(false);
      setEstadoAutoguardado('GUARDADO');
      setHoraAutoguardado(
        new Date().toLocaleTimeString('es-EC', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      );
    } catch {
      if (montadoRef.current) {
        setEstadoAutoguardado('ERROR');
      }
    }
  }, [
    cambiosPendientes,
    construirDatosInformativos,
    formulario,
    guardando,
    modoDemo,
    planSeleccionado,
    semanas,
    servicioPlanificaciones,
    soloLectura,
  ]);

  useEffect(() => {
    if (!cambiosPendientes || soloLectura || !planSeleccionado) {
      return undefined;
    }
    const temporizador = setTimeout(() => {
      ejecutarAutoguardado().catch(() => undefined);
    }, intervaloAutoguardadoMs);
    return () => {
      clearTimeout(temporizador);
    };
  }, [
    cambiosPendientes,
    ejecutarAutoguardado,
    intervaloAutoguardadoMs,
    planSeleccionado,
    soloLectura,
  ]);

  const manejarGuardar = async (evento: FormEvent) => {
    evento.preventDefault();
    setMensajeExito(null);
    setMensajeError(null);

    if (soloLectura) {
      setMensajeError(
        'Una planificación en revisión o aprobada no se puede editar directamente.',
      );
      return;
    }

    const errorValidacion =
      validarFormularioPlanificacionParte1(formulario) ??
      validarSemanasErca(semanas);
    if (errorValidacion) {
      setMensajeError(errorValidacion);
      return;
    }

    // Con asignaciones cargadas se usa el id real; sin ellas (vista de ejemplo) se conserva el identificador local
    const asignacionReal = asignaciones.find((a) => a.cursoId === formulario.cursoId && a.materiaId === formulario.materiaId);
    if (asignaciones.length > 0 && !asignacionReal && !planSeleccionado) {
      setMensajeError('No tienes asignada esa materia en ese curso. Elige una de tus materias.');
      return;
    }
    const asignacionId = asignacionReal?.id ?? `${formulario.cursoId}-${formulario.materiaId}`;
    const datosInformativos = construirDatosInformativos();

    setGuardando(true);
    try {
      if (modoDemo) {
        const nuevaOActualizada: Planificacion = planSeleccionado
          ? {
              ...planSeleccionado,
              unidad: Number(formulario.unidad),
              titulo: formulario.titulo.trim(),
              datosInformativos,
              semanas,
              version: planSeleccionado.version + 1,
            }
          : {
              id: `plan-demo-${Date.now()}`,
              asignacionId,
              unidad: Number(formulario.unidad),
              titulo: formulario.titulo.trim(),
              estado: 'BORRADOR',
              datosInformativos,
              semanas,
              version: 1,
            };

        setPlanificaciones((prev) =>
          planSeleccionado
            ? prev.map((p) =>
                p.id === planSeleccionado.id ? nuevaOActualizada : p,
              )
            : [nuevaOActualizada, ...prev],
        );
        setPlanSeleccionadoId(nuevaOActualizada.id);
        setCambiosPendientes(false);
        setEstadoAutoguardado('GUARDADO');
        setMensajeExito(
          planSeleccionado
            ? 'Borrador de planificación actualizado en vista local.'
            : 'Nueva planificación creada en estado Borrador (vista local).',
        );
        return;
      }

      const resultado = planSeleccionado
        ? await servicioPlanificaciones.actualizarPlanificacion(
            planSeleccionado.id,
            {
              titulo: formulario.titulo.trim(),
              datosInformativos,
              semanas,
              version: planSeleccionado.version,
            },
          )
        : await servicioPlanificaciones
            .crearPlanificacion({
              asignacionId,
              unidad: Number(formulario.unidad),
              titulo: formulario.titulo.trim(),
              datosInformativos,
            })
            // El alta no lleva semanas: las semanas ERCA ya escritas se guardan enseguida sobre la unidad creada
            .then((creada) =>
              semanas.length > 0
                ? servicioPlanificaciones.actualizarPlanificacion(creada.id, {
                    titulo: creada.titulo,
                    datosInformativos,
                    semanas,
                    version: creada.version,
                  })
                : creada,
            );

      setPlanificaciones((prev) =>
        planSeleccionado
          ? prev.map((p) => (p.id === planSeleccionado.id ? resultado : p))
          : [resultado, ...prev],
      );
      setPlanSeleccionadoId(resultado.id);
      if (resultado.semanas && resultado.semanas.length > 0) {
        setSemanas(resultado.semanas);
      }
      setCambiosPendientes(false);
      setEstadoAutoguardado('GUARDADO');
      setMensajeExito(
        planSeleccionado
          ? `Planificación "${resultado.titulo}" actualizada correctamente.`
          : `Planificación "${resultado.titulo}" guardada en Borrador.`,
      );
    } catch (error) {
      setMensajeError(
        extraerMensajeError(
          error,
          'No se pudo guardar el borrador de la planificación.',
        ),
      );
    } finally {
      setGuardando(false);
    }
  };

  const manejarCambioEstado = async (destino: EstadoPlanificacion) => {
    if (!planSeleccionado) {
      return;
    }
    setMensajeExito(null);
    setMensajeError(null);

    if (destino === 'EN_REVISION') {
      const errorRequisitos = validarListaParaRevision(
        formulario.titulo,
        construirDatosInformativos(),
        semanas,
      );
      if (errorRequisitos) {
        setMensajeError(errorRequisitos);
        return;
      }
    }

    setGuardando(true);
    try {
      // Si hay cambios sin guardar (el autoguardado aún no corrió), se guardan antes de enviar a revisión
      let vigente = planSeleccionado;
      if (
        destino === 'EN_REVISION' &&
        cambiosPendientes &&
        !modoDemo &&
        esPlanificacionEditable(planSeleccionado.estado)
      ) {
        vigente = await servicioPlanificaciones.actualizarPlanificacion(
          planSeleccionado.id,
          {
            titulo: formulario.titulo.trim(),
            datosInformativos: construirDatosInformativos(),
            semanas,
            version: planSeleccionado.version,
          },
        );
      }
      const ahora = new Date().toISOString();
      const actualizado: Planificacion =
        modoDemo || !servicioPlanificaciones.cambiarEstadoPlanificacion
          ? {
              ...planSeleccionado,
              estado: destino,
              enviadaEn:
                destino === 'EN_REVISION' ? ahora : planSeleccionado.enviadaEn,
              revisadaEn:
                destino === 'APROBADA' || destino === 'CON_OBSERVACIONES'
                  ? ahora
                  : planSeleccionado.revisadaEn,
              version: planSeleccionado.version + 1,
            }
          : await servicioPlanificaciones.cambiarEstadoPlanificacion(
              planSeleccionado.id,
              {
                estado: destino,
                version: vigente.version,
              },
            );

      setPlanificaciones((prev) =>
        prev.map((p) => (p.id === actualizado.id ? actualizado : p)),
      );
      setCambiosPendientes(false);
      setMensajeExito(
        `Estado actualizado a "${METADATOS_ESTADO[actualizado.estado].etiqueta}".`,
      );
    } catch (error) {
      setMensajeError(
        extraerMensajeError(
          error,
          'No se pudo cambiar el estado de la planificación.',
        ),
      );
    } finally {
      setGuardando(false);
    }
  };

  const manejarCrearObservacion = async (campo: string, texto: string) => {
    if (!planSeleccionado) {
      return;
    }
    setMensajeExito(null);
    setMensajeError(null);
    setGuardando(true);
    try {
      const nuevaObs: ObservacionPlanificacion =
        modoDemo || !servicioPlanificaciones.crearObservacionPlanificacion
          ? {
              id: `obs-demo-${Date.now()}`,
              planificacionId: planSeleccionado.id,
              autorUsuarioId: 'admin-demo',
              campo,
              texto,
              resuelta: false,
              version: 1,
            }
          : await servicioPlanificaciones.crearObservacionPlanificacion(
              planSeleccionado.id,
              { campo, texto },
            );

      setPlanificaciones((prev) =>
        prev.map((p) =>
          p.id === planSeleccionado.id
            ? {
                ...p,
                observaciones: [...(p.observaciones ?? []), nuevaObs],
              }
            : p,
        ),
      );
      setMensajeExito('Observación por campo registrada correctamente.');
    } catch (error) {
      setMensajeError(
        extraerMensajeError(
          error,
          'No se pudo registrar la observación por campo.',
        ),
      );
    } finally {
      setGuardando(false);
    }
  };

  const cargarHistorialPlanificacion = useCallback(
    async (planId: string) => {
      if (omitirCargaRemota || !servicioPlanificaciones.listarHistorialPlanificacion) {
        setEventosHistorial([
          {
            id: `ev-demo-${planId}`,
            entidad: 'PLANIFICACION',
            entidadId: planId,
            accion: 'CREATE',
            valorAnterior: null,
            valorNuevo: { estado: 'BORRADOR', version: 1 },
            usuarioId: nombreDocente,
            ocurridoEn: '2026-12-10T09:00:00Z',
          },
        ]);
        return;
      }

      setCargandoHistorial(true);
      try {
        const lista =
          await servicioPlanificaciones.listarHistorialPlanificacion(planId);
        if (montadoRef.current && Array.isArray(lista)) {
          setEventosHistorial(lista);
        }
      } catch {
        if (montadoRef.current) {
          setEventosHistorial([]);
        }
      } finally {
        if (montadoRef.current) {
          setCargandoHistorial(false);
        }
      }
    },
    [nombreDocente, omitirCargaRemota, servicioPlanificaciones],
  );

  useEffect(() => {
    if (!planSeleccionadoId) {
      setEventosHistorial([]);
      return;
    }
    cargarHistorialPlanificacion(planSeleccionadoId).catch(() => undefined);
  }, [cargarHistorialPlanificacion, planSeleccionadoId]);

  const manejarAlternarResolucionObservacion = (observacionId: string) => {
    if (!planSeleccionado) {
      return;
    }
    const obsObjetivo = (planSeleccionado.observaciones ?? []).find(
      (o) => o.id === observacionId,
    );
    setPlanificaciones((prev) =>
      prev.map((p) =>
        p.id === planSeleccionado.id
          ? {
              ...p,
              observaciones: (p.observaciones ?? []).map((o) =>
                o.id === observacionId ? { ...o, resuelta: !o.resuelta } : o,
              ),
            }
          : p,
      ),
    );
    if (obsObjetivo && !obsObjetivo.resuelta && campoEnfocado === obsObjetivo.campo) {
      setCampoEnfocado(null);
    }
  };

  const manejarExportarPlanificacion = async (
    formato: FormatoExportacionPlanificacion,
  ) => {
    if (!planSeleccionado) {
      return;
    }
    setMensajeExito(null);
    setMensajeError(null);
    setGuardando(true);
    try {
      const resultado =
        modoDemo || !servicioPlanificaciones.exportarPlanificacion
          ? {
              blob: new Blob(
                [`Planificacion ${planSeleccionado.titulo} (${formato})`],
                { type: 'application/octet-stream' },
              ),
              nombreArchivo: `planificacion-unidad-${planSeleccionado.unidad}.${formato}`,
              formato,
            }
          : await servicioPlanificaciones.exportarPlanificacion(
              planSeleccionado.id,
              formato,
            );

      if (
        typeof URL !== 'undefined' &&
        typeof URL.createObjectURL === 'function'
      ) {
        const url = URL.createObjectURL(resultado.blob);
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = resultado.nombreArchivo;
        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();
        URL.revokeObjectURL?.(url);
      }

      setMensajeExito(
        `Documento exportado correctamente en ${formato.toUpperCase()}: ${resultado.nombreArchivo}.`,
      );
    } catch (error) {
      setMensajeError(
        extraerMensajeError(
          error,
          `No se pudo exportar la planificación a ${formato.toUpperCase()}.`,
        ),
      );
    } finally {
      setGuardando(false);
    }
  };

  const camposObservados = useMemo(
    () =>
      extraerCamposConObservacionesPendientes(
        planSeleccionado?.observaciones ?? [],
      ),
    [planSeleccionado?.observaciones],
  );

  const claseCampoInformativo = (campo: string) => {
    if (campoEnfocado === campo) {
      return 'border-rose-500 ring-2 ring-rose-300 bg-rose-50/40';
    }
    if (camposObservados.has(campo)) {
      return 'border-amber-400 bg-amber-50/40';
    }
    return 'border-slate-200 bg-surface';
  };

  const badgeObservadoInformativo = (campo: string) => {
    if (!camposObservados.has(campo) && campoEnfocado !== campo) {
      return null;
    }
    return (
      <span
        data-testid={`badge-observado-${campo}`}
        className="ml-2 inline-block px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold"
      >
        Observado
      </span>
    );
  };

  return (
    <div
      data-testid="pantalla-planificacion"
      className="space-y-6 motion-reduce:transition-none"
    >
      {/* Cabecera */}
      <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-accent-light text-accent-dark">
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            Plantilla oficial del Ministerio
          </span>
          <h2 className="font-display text-2xl font-bold text-primary">
            Planificación curricular — Datos informativos
          </h2>
          <p className="text-sm text-slate-600">
            Registra la unidad didáctica, fechas, objetivos de aprendizaje, ejes
            transversales, estándar ministerial y adaptaciones DUA en estado
            Borrador.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Vistas de planificación"
            className="inline-flex rounded-xl bg-surface p-1 border border-slate-200"
          >
            <button
              type="button"
              role="tab"
              aria-selected={vistaActiva === 'editor'}
              data-testid="tab-editor-planificacion"
              onClick={() => setVistaActiva('editor')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                vistaActiva === 'editor'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              Planificaciones
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={vistaActiva === 'calendario'}
              data-testid="tab-calendario-planificacion"
              onClick={() => setVistaActiva('calendario')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                vistaActiva === 'calendario'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              Vista de calendario
            </button>
          </div>

          {!esRevisor && (
            <button
              type="button"
              data-testid="btn-nueva-planificacion"
              onClick={() => {
                setVistaActiva('editor');
                iniciarNuevaPlanificacion();
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-semibold transition-colors motion-reduce:transition-none cursor-pointer shrink-0"
            >
              <FilePlus2 className="w-4 h-4" aria-hidden="true" />
              Nueva planificación
            </button>
          )}
        </div>
      </section>

      {modoDemo && (
        <div
          role="status"
          data-testid="aviso-modo-demo-plan"
          className="bg-accent-light/70 border border-amber-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-xs sm:text-sm text-primary"
        >
          <Info className="w-4 h-4 text-accent-dark shrink-0" aria-hidden="true" />
          <span>
            Datos de ejemplo: no hay conexión con el servidor de planificaciones.
          </span>
        </div>
      )}

      {vistaActiva === 'calendario' ? (
        <section
          data-testid="calendario-planificacion-docente"
          className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80"
        >
          <VistaCalendarioPlanificacion
            modo="docente"
            planificaciones={planificaciones}
          />
        </section>
      ) : (
      <>
      <BandejaRevisionPlanificaciones
        rolActivo={rolActivo}
        planificaciones={planificaciones}
        planSeleccionado={planSeleccionado}
        semanasActivas={semanas}
        campoEnfocado={campoEnfocado}
        procesando={guardando}
        alSeleccionarPlan={seleccionarPlan}
        alEnfocarCampo={setCampoEnfocado}
        alCrearObservacion={manejarCrearObservacion}
        alAlternarResolucionObservacion={manejarAlternarResolucionObservacion}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Listado lateral de planificaciones */}
        <aside className="xl:col-span-4 bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-primary">
              {esRevisor ? 'Planificaciones' : 'Mis planificaciones'}
            </h3>
            <select
              aria-label="Filtrar planificaciones por estado"
              data-testid="select-filtro-estado-plan"
              value={filtroEstado}
              onChange={(evento) =>
                setFiltroEstado(
                  evento.target.value as 'TODAS' | EstadoPlanificacion,
                )
              }
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-surface text-xs font-semibold text-primary focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="TODAS">Todas</option>
              <option value="BORRADOR">Borrador</option>
              <option value="EN_REVISION">En revisión</option>
              <option value="CON_OBSERVACIONES">Con observaciones</option>
              <option value="APROBADA">Aprobada</option>
            </select>
          </div>

          <ul
            data-testid="lista-planificaciones"
            className="space-y-2.5 max-h-[520px] overflow-y-auto"
          >
            {planificacionesFiltradas.length === 0 ? (
              <li className="text-xs text-slate-500 py-4 text-center">
                No hay planificaciones registradas con este filtro.
              </li>
            ) : (
              planificacionesFiltradas.map((plan) => {
                const seleccionada = plan.id === planSeleccionadoId;
                const meta = METADATOS_ESTADO[plan.estado];
                return (
                  <li key={plan.id}>
                    <button
                      type="button"
                      onClick={() => seleccionarPlan(plan)}
                      className={`w-full text-left rounded-xl p-3.5 border transition-colors motion-reduce:transition-none cursor-pointer space-y-1.5 ${
                        seleccionada
                          ? 'bg-accent-light/60 border-accent'
                          : 'bg-surface border-slate-200/70 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-500">
                          Unidad {plan.unidad}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${meta.claseBadge}`}
                        >
                          {meta.etiqueta}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-primary line-clamp-2">
                        {plan.titulo}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {plan.datosInformativos.cursoNombre || 'Curso'} ·{' '}
                        {plan.datosInformativos.materiaNombre || 'Materia'}
                      </p>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </aside>

        {/* Formulario Parte 1 */}
        <form
          onSubmit={manejarGuardar}
          className="xl:col-span-8 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="font-display text-lg font-bold text-primary">
                {planSeleccionado
                  ? `Editando Unidad ${planSeleccionado.unidad}`
                  : 'Nueva planificación curricular'}
              </h3>
              <p className="text-xs text-slate-500">
                Docente responsable: <strong>{docenteResponsable}</strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {estadoAutoguardado !== 'INACTIVO' && (
                <span
                  data-testid="estado-autoguardado-plan"
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                    estadoAutoguardado === 'ERROR'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : estadoAutoguardado === 'GUARDADO'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-surface text-slate-600 border-slate-200'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {textoEstadoAutoguardado(
                    estadoAutoguardado,
                    horaAutoguardado,
                  )}
                </span>
              )}
              {planSeleccionado && (
                <span
                  className={`px-3 py-1 rounded-full text-xs font-semibold border ${METADATOS_ESTADO[planSeleccionado.estado].claseBadge}`}
                >
                  Estado: {METADATOS_ESTADO[planSeleccionado.estado].etiqueta} · v
                  {planSeleccionado.version}
                </span>
              )}
            </div>
          </div>

          {planSeleccionado && (
            <FlujoEstadosPlanificacion
              planificacion={planSeleccionado}
              rolActivo={rolActivo}
              procesando={guardando}
              alSolicitarCambioEstado={manejarCambioEstado}
            />
          )}

          {soloLectura && (
            <div
              role="status"
              data-testid="aviso-plan-solo-lectura"
              className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 flex items-center gap-2.5 text-xs sm:text-sm text-sky-900"
            >
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              {esRevisor ? (
                <span>
                  Vista de revisión: el contenido lo edita solo el docente. Registra tus
                  observaciones por campo en la bandeja.
                </span>
              ) : (
                <span>
                  Esta planificación está en modo solo lectura porque su estado es{' '}
                  <strong>
                    {planSeleccionado &&
                      METADATOS_ESTADO[planSeleccionado.estado].etiqueta}
                  </strong>
                  .
                </span>
              )}
            </div>
          )}

          {mensajeExito && (
            <div
              role="status"
              data-testid="exito-planificacion"
              className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex items-center gap-2.5 text-xs sm:text-sm text-emerald-800"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{mensajeExito}</span>
            </div>
          )}

          {mensajeError && (
            <div
              role="alert"
              data-testid="error-planificacion"
              className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 flex items-start gap-2.5 text-xs sm:text-sm text-rose-800"
            >
              <ShieldAlert
                className="w-4 h-4 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{mensajeError}</span>
            </div>
          )}

          {/* Bloque 1: Datos informativos */}
          <fieldset disabled={soloLectura} className="space-y-4">
            <legend className="text-xs font-bold uppercase tracking-wider text-accent-dark mb-2">
              1. Datos informativos e identificación
            </legend>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                Curso
                <select
                  data-testid="select-plan-curso"
                  value={formulario.cursoId}
                  onChange={(e) => actualizarCampo('cursoId', e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  {cursos.map((curso) => (
                    <option key={curso.id} value={curso.id}>
                      {curso.nivel} {curso.paralelo}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                Materia
                <select
                  data-testid="select-plan-materia"
                  value={formulario.materiaId}
                  onChange={(e) => actualizarCampo('materiaId', e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  {materias.map((mat) => (
                    <option key={mat.id} value={mat.id}>
                      {mat.nombre} ({mat.codigo})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                Trimestre
                <select
                  data-testid="select-plan-trimestre"
                  value={formulario.trimestre}
                  onChange={(e) =>
                    actualizarCampo(
                      'trimestre',
                      Number(e.target.value) as 1 | 2 | 3,
                    )
                  }
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <option value={1}>Trimestre 1</option>
                  <option value={2}>Trimestre 2</option>
                  <option value={3}>Trimestre 3</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                Unidad N.º
                <input
                  type="number"
                  min={1}
                  max={12}
                  data-testid="input-plan-unidad"
                  value={formulario.unidad}
                  onChange={(e) => actualizarCampo('unidad', e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </label>

              <label className="sm:col-span-3 flex flex-col gap-1 text-xs font-semibold text-slate-700">
                <span>
                  Título de la unidad didáctica
                  {badgeObservadoInformativo('titulo')}
                </span>
                <input
                  type="text"
                  data-testid="input-plan-titulo"
                  placeholder="Ej. Ecuaciones cuadráticas y aplicaciones"
                  value={formulario.titulo}
                  onChange={(e) => actualizarCampo('titulo', e.target.value)}
                  className={`px-3 py-2 rounded-xl border text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent ${claseCampoInformativo('titulo')}`}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                Fecha de inicio
                <input
                  type="date"
                  data-testid="input-plan-fecha-inicio"
                  value={formulario.fechaInicio}
                  onChange={(e) =>
                    actualizarCampo('fechaInicio', e.target.value)
                  }
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                Fecha de finalización
                <input
                  type="date"
                  data-testid="input-plan-fecha-fin"
                  value={formulario.fechaFin}
                  onChange={(e) => actualizarCampo('fechaFin', e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-surface text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </label>
            </div>
          </fieldset>

          {/* Bloque 2: Elementos curriculares */}
          <fieldset disabled={soloLectura} className="space-y-4 pt-2">
            <legend className="text-xs font-bold uppercase tracking-wider text-accent-dark mb-2">
              2. Elementos curriculares y DUA
            </legend>

            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              <span>
                Objetivo de aprendizaje
                {badgeObservadoInformativo('objetivoAprendizaje')}
              </span>
              <textarea
                rows={3}
                data-testid="textarea-plan-objetivo"
                placeholder="Describe el objetivo específico de la unidad…"
                value={formulario.objetivoAprendizaje}
                onChange={(e) =>
                  actualizarCampo('objetivoAprendizaje', e.target.value)
                }
                className={`px-3 py-2 rounded-xl border text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent ${claseCampoInformativo('objetivoAprendizaje')}`}
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              <span>
                Ejes transversales
                {badgeObservadoInformativo('ejesTransversales')}
              </span>
              <input
                type="text"
                data-testid="input-plan-ejes"
                placeholder="Ej. Interculturalidad, ciudadanía democrática, cuidado ambiental"
                value={formulario.ejesTransversales}
                onChange={(e) =>
                  actualizarCampo('ejesTransversales', e.target.value)
                }
                className={`px-3 py-2 rounded-xl border text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent ${claseCampoInformativo('ejesTransversales')}`}
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              <span>
                Estándar de aprendizaje / Criterio de evaluación
                {badgeObservadoInformativo('estandarAprendizaje')}
              </span>
              <textarea
                rows={2}
                data-testid="textarea-plan-estandar"
                placeholder="Código y descripción del estándar oficial…"
                value={formulario.estandarAprendizaje}
                onChange={(e) =>
                  actualizarCampo('estandarAprendizaje', e.target.value)
                }
                className={`px-3 py-2 rounded-xl border text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent ${claseCampoInformativo('estandarAprendizaje')}`}
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              <span>
                Adaptaciones curriculares / Diseño Universal de Aprendizaje (DUA)
                {badgeObservadoInformativo('adaptacionesDua')}
              </span>
              <textarea
                rows={2}
                data-testid="textarea-plan-dua"
                placeholder="Estrategias de accesibilidad, representación y expresión…"
                value={formulario.adaptacionesDua}
                onChange={(e) =>
                  actualizarCampo('adaptacionesDua', e.target.value)
                }
                className={`px-3 py-2 rounded-xl border text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent ${claseCampoInformativo('adaptacionesDua')}`}
              />
            </label>
          </fieldset>

          <TablaSemanasErca
            semanas={semanas}
            planificacionId={planSeleccionado?.id ?? 'nueva'}
            soloLectura={soloLectura}
            camposObservados={camposObservados}
            campoEnfocado={campoEnfocado}
            alCambiarSemanas={manejarCambioSemanas}
          />

          <div className={`${esRevisor ? 'hidden' : 'flex'} flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-100`}>
            <button
              type="submit"
              data-testid="btn-guardar-planificacion"
              disabled={soloLectura || guardando}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-dark disabled:opacity-50 text-white text-sm font-semibold transition-colors motion-reduce:transition-none cursor-pointer"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              {guardando ? 'Guardando…' : 'Guardar borrador'}
            </button>
          </div>
        </form>
      </div>

      {planSeleccionado && (
        <PanelExportacionPlanificacion
          planificacion={planSeleccionado}
          semanas={semanas}
          exportando={guardando}
          alExportar={manejarExportarPlanificacion}
        />
      )}

      {planSeleccionado && (
        <PanelHistorialPlanificacion
          versionActual={planSeleccionado.version}
          eventos={eventosHistorial}
          cargando={cargandoHistorial}
          alActualizar={() => {
            cargarHistorialPlanificacion(planSeleccionado.id).catch(
              () => undefined,
            );
          }}
        />
      )}
      </>
      )}
    </div>
  );
}
