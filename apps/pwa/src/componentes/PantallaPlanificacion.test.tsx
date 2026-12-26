import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorHttpApi } from '../api/clienteHttp';
import type { Planificacion } from '../api/planificacionesApi';
import {
  PantallaPlanificacion,
  esPlanificacionEditable,
  validarFormularioPlanificacionParte1,
} from './PantallaPlanificacion';

const PLAN_BORRADOR: Planificacion = {
  id: 'plan-1',
  asignacionId: 'demo-curso-1-demo-mat-1',
  unidad: 1,
  titulo: 'Ecuaciones de primer grado',
  estado: 'BORRADOR',
  datosInformativos: {
    cursoNombre: '8vo EGB A',
    materiaNombre: 'Matemática',
    docenteNombre: 'Hugo Arias',
    trimestre: 1,
    fechaInicio: '2026-09-07',
    fechaFin: '2026-10-16',
    objetivoAprendizaje: 'Resolver ecuaciones lineales.',
    ejesTransversales: 'Pensamiento crítico',
    estandarAprendizaje: 'E.M.4.1',
    adaptacionesDua: 'Apoyo visual',
  },
  version: 1,
};

const PLAN_APROBADA: Planificacion = {
  ...PLAN_BORRADOR,
  id: 'plan-2',
  unidad: 2,
  titulo: 'Funciones lineales',
  estado: 'APROBADA',
  version: 3,
};

describe('PantallaPlanificacion — Parte 1 (RF-09)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('valida campos obligatorios, rango de unidad, fechas y estados editables', () => {
    expect(esPlanificacionEditable('BORRADOR')).toBe(true);
    expect(esPlanificacionEditable('CON_OBSERVACIONES')).toBe(true);
    expect(esPlanificacionEditable('EN_REVISION')).toBe(false);
    expect(esPlanificacionEditable('APROBADA')).toBe(false);

    expect(
      validarFormularioPlanificacionParte1({
        cursoId: 'c1',
        materiaId: 'm1',
        trimestre: 1,
        unidad: '1',
        titulo: 'Abc',
        fechaInicio: '2026-09-07',
        fechaFin: '2026-10-16',
        objetivoAprendizaje: 'Obj',
        ejesTransversales: 'Eje',
        estandarAprendizaje: 'Est',
        adaptacionesDua: '',
      }),
    ).toMatch(/5 caracteres/i);

    expect(
      validarFormularioPlanificacionParte1({
        cursoId: 'c1',
        materiaId: 'm1',
        trimestre: 1,
        unidad: '1',
        titulo: 'Unidad válida',
        fechaInicio: '2026-10-20',
        fechaFin: '2026-10-01',
        objetivoAprendizaje: 'Obj',
        ejesTransversales: 'Eje',
        estandarAprendizaje: 'Est',
        adaptacionesDua: '',
      }),
    ).toMatch(/anterior/i);

    expect(
      validarFormularioPlanificacionParte1({
        cursoId: 'c1',
        materiaId: 'm1',
        trimestre: 1,
        unidad: '2',
        titulo: 'Geometría plana',
        fechaInicio: '2026-09-07',
        fechaFin: '2026-10-16',
        objetivoAprendizaje: 'Comprender polígonos.',
        ejesTransversales: 'Creatividad',
        estandarAprendizaje: 'E.M.4.2',
        adaptacionesDua: '',
      }),
    ).toBeNull();
  });

  it('rechaza unidades inválidas, fechas incompletas y campos obligatorios en blanco', () => {
    const valoresValidos = {
      cursoId: 'c1',
      materiaId: 'm1',
      trimestre: 1 as const,
      unidad: '1',
      titulo: 'Unidad válida',
      fechaInicio: '2026-09-07',
      fechaFin: '2026-10-16',
      objetivoAprendizaje: 'Comprender polígonos.',
      ejesTransversales: 'Creatividad',
      estandarAprendizaje: 'E.M.4.2',
      adaptacionesDua: '',
    };

    expect(
      validarFormularioPlanificacionParte1({ ...valoresValidos, unidad: '0' }),
    ).toMatch(/número entero entre 1 y 12/i);
    expect(
      validarFormularioPlanificacionParte1({
        ...valoresValidos,
        unidad: '1.5',
      }),
    ).toMatch(/número entero entre 1 y 12/i);
    expect(
      validarFormularioPlanificacionParte1({ ...valoresValidos, unidad: '13' }),
    ).toMatch(/número entero entre 1 y 12/i);
    expect(
      validarFormularioPlanificacionParte1({
        ...valoresValidos,
        fechaInicio: '',
      }),
    ).toMatch(/fechas de inicio y finalización/i);
    expect(
      validarFormularioPlanificacionParte1({
        ...valoresValidos,
        objetivoAprendizaje: '  ',
      }),
    ).toMatch(/objetivo de aprendizaje es obligatorio/i);
    expect(
      validarFormularioPlanificacionParte1({
        ...valoresValidos,
        ejesTransversales: '\t ',
      }),
    ).toMatch(/ejes transversales son obligatorios/i);
    expect(
      validarFormularioPlanificacionParte1({
        ...valoresValidos,
        estandarAprendizaje: ' ',
      }),
    ).toMatch(/estándar de aprendizaje ministerial es obligatorio/i);
    expect(
      validarFormularioPlanificacionParte1({
        ...valoresValidos,
        unidad: '12',
        fechaInicio: '2026-10-16',
        fechaFin: '2026-10-16',
      }),
    ).toBeNull();
  });

  it('crea una nueva planificación en borrador, bloquea edición si está APROBADA y maneja conflicto 409', async () => {
    const listarMock = vi
      .fn()
      .mockResolvedValue([PLAN_BORRADOR, PLAN_APROBADA]);
    const crearMock = vi.fn().mockResolvedValue({
      id: 'plan-3',
      asignacionId: 'demo-curso-1-demo-mat-1',
      unidad: 3,
      titulo: 'Proporcionalidad directa',
      estado: 'BORRADOR',
      datosInformativos: {
        objetivoAprendizaje: 'Aplicar reglas de tres.',
        ejesTransversales: 'Ciudadanía',
        estandarAprendizaje: 'E.M.4.3',
        adaptacionesDua: 'Gráficos',
      },
      version: 1,
    });
    const actualizarMock = vi
      .fn()
      .mockRejectedValueOnce(
        new ErrorHttpApi(409, 'CONFLICTO_VERSION', 'Versión obsoleta'),
      )
      // Tras crear, las semanas ERCA se guardan sobre la unidad nueva
      .mockImplementation(async (id: string, cuerpo: { semanas?: unknown[] }) => ({
        ...(await crearMock.mock.results[0].value),
        id,
        semanas: cuerpo.semanas ?? [],
        version: 2,
      }));

    render(
      <PantallaPlanificacion
        nombreDocente="Hugo Arias"
        servicioPlanificaciones={{
          listarPlanificaciones: listarMock,
          crearPlanificacion: crearMock,
          actualizarPlanificacion: actualizarMock,
        }}
        servicioAcademico={{
          listarCursos: vi.fn().mockResolvedValue([]),
          listarMaterias: vi.fn().mockResolvedValue([]),
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('lista-planificaciones')).toHaveTextContent(
        'Ecuaciones de primer grado',
      );
    });

    // Intenta guardar edición existente y recibe conflicto 409
    fireEvent.click(screen.getByTestId('btn-guardar-planificacion'));
    await waitFor(() => {
      expect(screen.getByTestId('error-planificacion')).toHaveTextContent(
        /409/,
      );
    });

    // Selecciona planificación APROBADA -> queda en solo lectura
    fireEvent.click(screen.getByText('Funciones lineales'));
    expect(screen.getByTestId('aviso-plan-solo-lectura')).toBeInTheDocument();
    expect(screen.getByTestId('btn-guardar-planificacion')).toBeDisabled();

    // Inicia nueva planificación y crea borrador
    fireEvent.click(screen.getByTestId('btn-nueva-planificacion'));
    fireEvent.change(screen.getByTestId('input-plan-unidad'), {
      target: { value: '3' },
    });
    fireEvent.change(screen.getByTestId('input-plan-titulo'), {
      target: { value: 'Proporcionalidad directa' },
    });
    fireEvent.change(screen.getByTestId('textarea-plan-objetivo'), {
      target: { value: 'Aplicar reglas de tres.' },
    });
    fireEvent.change(screen.getByTestId('input-plan-ejes'), {
      target: { value: 'Ciudadanía' },
    });
    fireEvent.change(screen.getByTestId('textarea-plan-estandar'), {
      target: { value: 'E.M.4.3' },
    });
    fireEvent.change(screen.getByTestId('textarea-plan-dua'), {
      target: { value: 'Gráficos' },
    });

    fireEvent.click(screen.getByTestId('btn-guardar-planificacion'));
    await waitFor(() => {
      expect(crearMock).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('exito-planificacion')).toHaveTextContent(
        /Proporcionalidad directa/,
      );
    });
    expect(actualizarMock).toHaveBeenLastCalledWith(
      'plan-3',
      expect.objectContaining({ version: 1, semanas: expect.any(Array) }),
    );
  });

  it('muestra aviso de modo demo ante fallo de red y permite crear en vista local', async () => {
    render(
      <PantallaPlanificacion
        servicioPlanificaciones={{
          listarPlanificaciones: vi.fn().mockRejectedValue(new Error('Sin red')),
          crearPlanificacion: vi.fn(),
          actualizarPlanificacion: vi.fn(),
        }}
        servicioAcademico={{
          listarCursos: vi.fn().mockResolvedValue([]),
          listarMaterias: vi.fn().mockResolvedValue([]),
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('aviso-modo-demo-plan')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('btn-guardar-planificacion'));
    await waitFor(() => {
      expect(screen.getByTestId('exito-planificacion')).toHaveTextContent(
        /actualizado en vista local/i,
      );
    });
  });

  it('muestra tabla semanal ERCA y ejecuta autoguardado de borrador tras editar actividades', async () => {
    const actualizarMock = vi.fn().mockResolvedValue({
      ...PLAN_BORRADOR,
      version: 2,
      semanas: [
        {
          id: 'sem-1',
          planificacionId: 'plan-1',
          numero: 1,
          inicio: '2026-09-07',
          fin: '2026-09-11',
          contenido: {
            destrezas: 'M.4.1.10',
            experiencia: 'Juego de balanzas',
            reflexion: '',
            conceptualizacion: '',
            aplicacion: '',
            recursos: '',
            indicadoresEvaluacion: '',
          },
          version: 1,
        },
      ],
    });

    render(
      <PantallaPlanificacion
        intervaloAutoguardadoMs={60}
        servicioPlanificaciones={{
          listarPlanificaciones: vi.fn().mockResolvedValue([PLAN_BORRADOR]),
          crearPlanificacion: vi.fn(),
          actualizarPlanificacion: actualizarMock,
        }}
        servicioAcademico={{
          listarCursos: vi.fn().mockResolvedValue([]),
          listarMaterias: vi.fn().mockResolvedValue([]),
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('tabla-semanas-erca')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('textarea-semana-1-experiencia'), {
      target: { value: 'Juego de balanzas' },
    });

    expect(
      screen.getByTestId('estado-autoguardado-plan'),
    ).toHaveTextContent(/Cambios sin guardar/i);

    await waitFor(() => {
      expect(actualizarMock).toHaveBeenCalledWith(
        'plan-1',
        expect.objectContaining({
          semanas: expect.arrayContaining([
            expect.objectContaining({
              contenido: expect.objectContaining({
                experiencia: 'Juego de balanzas',
              }),
            }),
          ]),
        }),
      );
      expect(
        screen.getByTestId('estado-autoguardado-plan'),
      ).toHaveTextContent(/Borrador guardado automáticamente/i);
    });
  });

  it('envía una planificación a revisión como DOCENTE y la bloquea en modo lectura', async () => {
    const planConSemana: Planificacion = {
      ...PLAN_BORRADOR,
      semanas: [
        {
          id: 'sem-1',
          planificacionId: 'plan-1',
          numero: 1,
          inicio: '2026-09-07',
          fin: '2026-09-11',
          contenido: {
            destrezas: 'M.4.1.10',
            experiencia: 'Balanza',
            reflexion: 'Preguntas',
            conceptualizacion: 'Despeje',
            aplicacion: 'Problemas',
            recursos: 'Guía',
            indicadoresEvaluacion: 'Resuelve',
          },
          version: 1,
        },
      ],
    };

    const cambiarEstadoMock = vi.fn().mockResolvedValue({
      ...planConSemana,
      estado: 'EN_REVISION',
      enviadaEn: '2026-12-14T12:00:00Z',
      version: 2,
    });

    render(
      <PantallaPlanificacion
        rolActivo="DOCENTE"
        servicioPlanificaciones={{
          listarPlanificaciones: vi.fn().mockResolvedValue([planConSemana]),
          crearPlanificacion: vi.fn(),
          actualizarPlanificacion: vi.fn(),
          cambiarEstadoPlanificacion: cambiarEstadoMock,
        }}
        servicioAcademico={{
          listarCursos: vi.fn().mockResolvedValue([]),
          listarMaterias: vi.fn().mockResolvedValue([]),
        }}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId('btn-transicion-EN_REVISION'),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('btn-transicion-EN_REVISION'));
    fireEvent.click(screen.getByTestId('btn-confirmar-cambio-estado'));

    await waitFor(() => {
      expect(cambiarEstadoMock).toHaveBeenCalledWith('plan-1', {
        estado: 'EN_REVISION',
        version: 1,
      });
      expect(screen.getByTestId('aviso-plan-solo-lectura')).toBeInTheDocument();
    });

    expect(screen.getByTestId('btn-guardar-planificacion')).toBeDisabled();
    expect(screen.getByTestId('textarea-plan-objetivo')).toBeDisabled();
    expect(
      screen.queryByTestId('btn-transicion-EN_REVISION'),
    ).not.toBeInTheDocument();
  });

  it('no envía a revisión una planificación incompleta', async () => {
    const cambiarEstadoMock = vi.fn().mockResolvedValue(PLAN_BORRADOR);

    render(
      <PantallaPlanificacion
        rolActivo="DOCENTE"
        servicioPlanificaciones={{
          listarPlanificaciones: vi.fn().mockResolvedValue([PLAN_BORRADOR]),
          crearPlanificacion: vi.fn(),
          actualizarPlanificacion: vi.fn(),
          cambiarEstadoPlanificacion: cambiarEstadoMock,
        }}
        servicioAcademico={{
          listarCursos: vi.fn().mockResolvedValue([]),
          listarMaterias: vi.fn().mockResolvedValue([]),
        }}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId('btn-transicion-EN_REVISION'),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('btn-transicion-EN_REVISION'));
    fireEvent.click(screen.getByTestId('btn-confirmar-cambio-estado'));

    await waitFor(() => {
      expect(screen.getByTestId('error-planificacion')).toHaveTextContent(
        /Registra al menos una actividad en las fases ERCA/i,
      );
    });
    expect(cambiarEstadoMock).not.toHaveBeenCalled();
  });

  it('permite al Administrador registrar observación sobre un campo y resaltarlo', async () => {
    const planRevision: Planificacion = {
      ...PLAN_BORRADOR,
      estado: 'EN_REVISION',
      observaciones: [],
    };
    const crearObsMock = vi.fn().mockResolvedValue({
      id: 'obs-1',
      planificacionId: 'plan-1',
      autorUsuarioId: 'admin-1',
      campo: 'objetivoAprendizaje',
      texto: 'Precisar verbo medible en el objetivo.',
      resuelta: false,
      version: 1,
    });

    render(
      <PantallaPlanificacion
        rolActivo="ADMIN"
        servicioPlanificaciones={{
          listarPlanificaciones: vi.fn().mockResolvedValue([planRevision]),
          crearPlanificacion: vi.fn(),
          actualizarPlanificacion: vi.fn(),
          crearObservacionPlanificacion: crearObsMock,
        }}
        servicioAcademico={{
          listarCursos: vi.fn().mockResolvedValue([]),
          listarMaterias: vi.fn().mockResolvedValue([]),
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('cola-revision-admin')).toHaveTextContent(
        'Ecuaciones de primer grado',
      );
    });

    fireEvent.change(screen.getByTestId('select-campo-observacion'), {
      target: { value: 'objetivoAprendizaje' },
    });
    fireEvent.change(screen.getByTestId('textarea-texto-observacion'), {
      target: { value: 'Precisar verbo medible en el objetivo.' },
    });
    fireEvent.click(screen.getByTestId('btn-registrar-observacion'));

    await waitFor(() => {
      expect(crearObsMock).toHaveBeenCalledWith('plan-1', {
        campo: 'objetivoAprendizaje',
        texto: 'Precisar verbo medible en el objetivo.',
      });
      expect(
        screen.getByTestId('badge-observado-objetivoAprendizaje'),
      ).toBeInTheDocument();
    });
    // El Vicerrectorado revisa pero no redacta: sin alta, sin guardado y en solo lectura
    expect(screen.queryByTestId('btn-nueva-planificacion')).not.toBeInTheDocument();
    expect(screen.getByTestId('btn-guardar-planificacion')).toBeDisabled();
    expect(screen.getByTestId('aviso-plan-solo-lectura')).toHaveTextContent(/Vista de revisión/);
  });

  it('muestra historial inalterable de cambios y permite resolver observaciones resaltadas', async () => {
    const planObservado: Planificacion = {
      ...PLAN_BORRADOR,
      estado: 'CON_OBSERVACIONES',
      version: 3,
      observaciones: [
        {
          id: 'obs-10',
          planificacionId: 'plan-1',
          autorUsuarioId: 'admin-1',
          campo: 'objetivoAprendizaje',
          texto: 'Incluir criterio medible.',
          resuelta: false,
          version: 1,
        },
      ],
    };

    const listarHistorialMock = vi.fn().mockResolvedValue([
      {
        id: 'aud-1',
        entidad: 'PLANIFICACION',
        entidadId: 'plan-1',
        accion: 'APROBACION',
        valorAnterior: { estado: 'EN_REVISION', version: 1 },
        valorNuevo: { estado: 'APROBADA', version: 2 },
        usuarioId: 'vicerrector.perez',
        ocurridoEn: '2026-12-14T15:00:00Z',
      },
      {
        id: 'aud-2',
        entidad: 'PLANIFICACION',
        entidadId: 'plan-1',
        accion: 'CAMBIO_APROBADA',
        valorAnterior: {
          estado: 'APROBADA',
          version: 2,
          documento: { titulo: 'Ecuaciones v2' },
        },
        valorNuevo: {
          estado: 'APROBADA',
          version: 3,
          documento: { titulo: 'Ecuaciones de primer grado' },
        },
        usuarioId: 'hugo.arias',
        ocurridoEn: '2026-12-15T10:30:00Z',
      },
    ]);

    render(
      <PantallaPlanificacion
        rolActivo="DOCENTE"
        servicioPlanificaciones={{
          listarPlanificaciones: vi.fn().mockResolvedValue([planObservado]),
          crearPlanificacion: vi.fn(),
          actualizarPlanificacion: vi.fn(),
          listarHistorialPlanificacion: listarHistorialMock,
        }}
        servicioAcademico={{
          listarCursos: vi.fn().mockResolvedValue([]),
          listarMaterias: vi.fn().mockResolvedValue([]),
        }}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId('panel-historial-planificacion'),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('lista-eventos-historial-plan'),
      ).toHaveTextContent('Aprobación oficial');
    });

    expect(
      screen.getByTestId('badge-observado-objetivoAprendizaje'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('resumen-observaciones-pendientes'),
    ).toHaveTextContent('1 pendientes · 0 resueltas');

    fireEvent.click(screen.getByTestId('btn-resolver-observacion-obs-10'));
    expect(
      screen.queryByTestId('badge-observado-objetivoAprendizaje'),
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId('resumen-observaciones-pendientes'),
    ).toHaveTextContent('0 pendientes · 1 resueltas');
  });

  it('verifica criterios oficiales y exporta a Word y PDF cuando la planificación está APROBADA', async () => {
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn().mockReturnValue('blob:mock-doc'),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
      () => undefined,
    );

    const planLista: Planificacion = {
      ...PLAN_APROBADA,
      semanas: [
        {
          id: 'sem-1',
          planificacionId: 'plan-2',
          numero: 1,
          inicio: '2026-10-19',
          fin: '2026-10-23',
          contenido: {
            destrezas: 'M.4.1.12',
            experiencia: 'Situación problema',
            reflexion: 'Preguntas guía',
            conceptualizacion: 'Definición formal',
            aplicacion: 'Ejercicios de práctica',
            recursos: 'Texto y pizarra',
            indicadoresEvaluacion: 'Aplica funciones lineales',
          },
          version: 1,
        },
      ],
    };

    const exportarMock = vi
      .fn()
      .mockResolvedValueOnce({
        blob: new Blob(['PK'], { type: 'application/octet-stream' }),
        nombreArchivo: 'plan-unidad2.docx',
        formato: 'docx',
      })
      .mockResolvedValueOnce({
        blob: new Blob(['%PDF'], { type: 'application/pdf' }),
        nombreArchivo: 'plan-unidad2.pdf',
        formato: 'pdf',
      });

    render(
      <PantallaPlanificacion
        servicioPlanificaciones={{
          listarPlanificaciones: vi.fn().mockResolvedValue([planLista]),
          crearPlanificacion: vi.fn(),
          actualizarPlanificacion: vi.fn(),
          exportarPlanificacion: exportarMock,
        }}
        servicioAcademico={{
          listarCursos: vi.fn().mockResolvedValue([]),
          listarMaterias: vi.fn().mockResolvedValue([]),
        }}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId('verificacion-formato-oficial'),
      ).toHaveTextContent('5/5 criterios cumplidos');
    });

    fireEvent.click(screen.getByTestId('btn-exportar-plan-docx'));
    await waitFor(() => {
      expect(exportarMock).toHaveBeenCalledWith('plan-2', 'docx');
      expect(screen.getByTestId('exito-planificacion')).toHaveTextContent(
        'plan-unidad2.docx',
      );
    });

    fireEvent.click(screen.getByTestId('btn-exportar-plan-pdf'));
    await waitFor(() => {
      expect(exportarMock).toHaveBeenCalledWith('plan-2', 'pdf');
      expect(screen.getByTestId('exito-planificacion')).toHaveTextContent(
        'plan-unidad2.pdf',
      );
    });
  });

  it('alterna a la vista de calendario del docente mostrando semanas aprobadas y permitiendo incluir borradores', async () => {
    const planAprobadaConSemana: Planificacion = {
      ...PLAN_APROBADA,
      datosInformativos: {
        ...PLAN_APROBADA.datosInformativos,
        materiaNombre: 'Matemática',
        cursoNombre: '9no EGB A',
      },
      semanas: [
        {
          id: 'sem-cal-1',
          planificacionId: PLAN_APROBADA.id,
          numero: 1,
          inicio: '2026-10-19',
          fin: '2026-10-23',
          contenido: {
            destrezas: 'Graficar funciones lineales',
            experiencia: 'Tabla de valores',
            reflexion: 'Preguntas guía',
            conceptualizacion: 'Ecuación de la recta',
            aplicacion: 'Taller de gráficas',
            recursos: 'Cuaderno',
            indicadoresEvaluacion: 'Traza rectas con precisión',
          },
          version: 1,
        },
      ],
    };

    render(
      <PantallaPlanificacion
        servicioPlanificaciones={{
          listarPlanificaciones: vi
            .fn()
            .mockResolvedValue([PLAN_BORRADOR, planAprobadaConSemana]),
          crearPlanificacion: vi.fn(),
          actualizarPlanificacion: vi.fn(),
        }}
        servicioAcademico={{
          listarCursos: vi.fn().mockResolvedValue([]),
          listarMaterias: vi.fn().mockResolvedValue([]),
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('lista-planificaciones')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('tab-calendario-planificacion'));

    const calendarioDocente = screen.getByTestId(
      'calendario-planificacion-docente',
    );
    expect(calendarioDocente).toHaveTextContent(
      `Semana 1 — ${PLAN_APROBADA.titulo}`,
    );
    expect(calendarioDocente).not.toHaveTextContent(PLAN_BORRADOR.titulo);

    fireEvent.click(screen.getByTestId('toggle-solo-aprobadas-calendario'));
    expect(calendarioDocente).toHaveTextContent(PLAN_BORRADOR.titulo);

    fireEvent.click(screen.getByTestId('tab-editor-planificacion'));
    expect(screen.getByTestId('lista-planificaciones')).toBeInTheDocument();
  });
});
