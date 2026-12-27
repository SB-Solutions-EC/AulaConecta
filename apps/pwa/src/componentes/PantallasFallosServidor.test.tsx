import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { servicioAcademicoConfigApi } from '../api/academicoConfigApi';
import { servicioAsistenciaApi, type RegistroAsistencia } from '../api/asistenciaApi';
import { servicioCalificacionesApi, type RegistroCalificacion } from '../api/calificacionesApi';
import { calificarTareasApi } from '../api/calificarTareasApi';
import { ErrorHttpApi } from '../api/clienteHttp';
import { servicioComportamientoApi } from '../api/comportamientoApi';
import { servicioParametrosApi } from '../api/parametrosApi';
import { servicioTareasApi } from '../api/tareasApi';
import { PantallaAsistencia, fechaDentroDelAnio } from './PantallaAsistencia';
import { PantallaComportamiento } from './PantallaComportamiento';
import { PantallaLibretaCalificaciones } from './PantallaLibretaCalificaciones';
import { PantallaMatricula } from './PantallaMatricula';
import { PantallaParametros } from './PantallaParametros';
import { PantallaTareas } from './PantallaTareas';

// Lo que muestra la PWA cuando el servidor falla o no tiene el dato: nunca un éxito ni datos de ejemplo.
// Todos los identificadores y nombres son inventados.

const ANIO = '10000000-0000-4000-8000-000000000001';
const CURSO = '20000000-0000-4000-8000-000000000001';
const MATEMATICA = '30000000-0000-4000-8000-000000000001';
const LENGUA = '30000000-0000-4000-8000-000000000002';
const ASIGNACION = '40000000-0000-4000-8000-000000000001';
const MATR_ANA = '50000000-0000-4000-8000-000000000001';
const MATR_BRUNO = '50000000-0000-4000-8000-000000000002';
const PERIODO = '60000000-0000-4000-8000-000000000001';

const noDisponible = () => new ErrorHttpApi(503, 'NO_DISPONIBLE', 'Servicio no disponible.');

const curso = { id: CURSO, anioLectivoId: ANIO, nivel: '8vo EGB', paralelo: 'A', version: 1 };

function simularCatalogos() {
  // El curso y la materia del docente no son los primeros del catálogo
  vi.spyOn(servicioAcademicoConfigApi, 'listarAniosLectivos').mockResolvedValue([
    { id: ANIO, nombre: 'Año de prueba', inicio: '2000-01-01', fin: '2099-12-31', activo: true, version: 1 },
  ]);
  vi.spyOn(servicioAcademicoConfigApi, 'listarCursos').mockResolvedValue([
    { ...curso, id: '20000000-0000-4000-8000-000000000009', paralelo: 'Z' },
    curso,
  ]);
  vi.spyOn(servicioAcademicoConfigApi, 'listarMaterias').mockResolvedValue([
    { id: LENGUA, codigo: 'LEN', nombre: 'Lengua', area: null, version: 1 },
    { id: MATEMATICA, codigo: 'MAT', nombre: 'Matemática', area: null, version: 1 },
  ]);
  vi.spyOn(servicioAcademicoConfigApi, 'listarPeriodos').mockResolvedValue([
    { id: PERIODO, anioLectivoId: ANIO, numero: 1, inicio: '2000-01-01', fin: '2099-12-31', cerrado: false, version: 1 },
  ]);
  vi.spyOn(calificarTareasApi, 'asignaciones').mockResolvedValue([
    { id: ASIGNACION, cursoId: CURSO, materiaId: MATEMATICA },
  ]);
  vi.spyOn(calificarTareasApi, 'estudiantes').mockResolvedValue([
    { matriculaId: MATR_ANA, estudiante: { id: 'est-ana', nombres: 'Ana', apellidos: 'Simulada' } },
    { matriculaId: MATR_BRUNO, estudiante: { id: 'est-bruno', nombres: 'Bruno', apellidos: 'Simulado' } },
  ]);
}

beforeEach(simularCatalogos);
afterEach(() => {
  vi.restoreAllMocks();
});

describe('Matrícula sin el servicio de contactos', () => {
  const servicios = () => ({
    listarEstudiantes: vi.fn().mockResolvedValue([]),
    listarRepresentantes: vi.fn().mockResolvedValue([]),
    listarMatriculas: vi.fn().mockResolvedValue([]),
    listarContactos: vi.fn().mockRejectedValue(new ErrorHttpApi(404, 'HTTP_404', 'Error HTTP 404')),
    crearPersona: vi.fn().mockImplementation((s: { tipo: string }) => Promise.resolve({ id: `id-${s.tipo}`, usuarioId: `usr-${s.tipo}` })),
    crearRepresentacion: vi.fn().mockResolvedValue({}),
    crearMatricula: vi.fn().mockResolvedValue({}),
    crearContacto: vi.fn().mockRejectedValue(new ErrorHttpApi(404, 'HTTP_404', 'Error HTTP 404')),
    actualizarConsentimiento: vi.fn(),
  });

  it('carga los cursos y avisa en la sección de contactos, sin decir que no hay ninguno', async () => {
    render(<PantallaMatricula servicioMatriculas={servicios()} servicioAcademico={{ listarCursos: vi.fn().mockResolvedValue([curso]) }} />);

    expect(await screen.findByLabelText('Curso a matricular')).toHaveValue(CURSO);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByTestId('aviso-contactos-no-disponibles')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Contactos y consentimiento/i }));
    expect(screen.getByTestId('error-contactos')).toHaveTextContent(/No se pudieron consultar los contactos/i);
    expect(screen.queryByText(/Aún no hay contactos/i)).not.toBeInTheDocument();
  });

  it.each(['listarEstudiantes', 'listarMatriculas'] as const)('no oculta el error de %s', async (metodo) => {
    const api = servicios();
    api[metodo].mockRejectedValue(new ErrorHttpApi(500, 'ERROR', `Falló ${metodo}`));
    render(<PantallaMatricula servicioMatriculas={api} servicioAcademico={{ listarCursos: vi.fn().mockResolvedValue([curso]) }} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(`Falló ${metodo}`);
  });

  it('si solo falla el contacto, dice que la matrícula se guardó y que el WhatsApp no', async () => {
    const api = servicios();
    render(<PantallaMatricula servicioMatriculas={api} servicioAcademico={{ listarCursos: vi.fn().mockResolvedValue([curso]) }} />);
    const escribir = (etiqueta: RegExp, valor: string) => fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
    await screen.findByLabelText('Curso a matricular');
    escribir(/Nombres del estudiante/i, 'Ana');
    escribir(/Apellidos del estudiante/i, 'Simulada');
    escribir(/Cédula del estudiante/i, '9900000001');
    escribir(/Nombres del representante/i, 'Rosa');
    escribir(/Apellidos del representante/i, 'Simulada');
    escribir(/Cédula del representante/i, '9900000002');
    escribir(/WhatsApp \(formato/i, '+593000000000');
    fireEvent.click(screen.getByRole('button', { name: /Registrar matrícula/i }));

    expect(await screen.findByTestId('aviso-contacto-no-guardado')).toHaveTextContent(/La matrícula se guardó, pero el WhatsApp \+593000000000/i);
    expect(api.crearMatricula).toHaveBeenCalledTimes(1);
    expect(api.crearContacto).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).not.toHaveTextContent(/WhatsApp/i);
  });
});

describe('Con un 503 no se anuncia un éxito', () => {
  it('Tareas: no publica, no agrega la tarea y conserva lo escrito', async () => {
    vi.spyOn(servicioTareasApi, 'listarTareas').mockResolvedValue([]);
    const crear = vi.spyOn(servicioTareasApi, 'crearTarea').mockRejectedValue(noDisponible());
    render(<PantallaTareas rolActivo="DOCENTE" nombreUsuario="docente.demo" tareasIniciales={[]} />);
    fireEvent.change(screen.getByTestId('input-titulo-tarea'), { target: { value: 'Maqueta' } });
    fireEvent.click(screen.getByTestId('boton-publicar-tarea'));

    expect(await screen.findByTestId('aviso-error-tareas')).toHaveTextContent(/no se publicó.*503/i);
    expect(crear).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('aviso-exito-tareas')).not.toBeInTheDocument();
    expect(screen.queryByText('Maqueta')).not.toBeInTheDocument();
    expect(screen.getByTestId('input-titulo-tarea')).toHaveValue('Maqueta');
  });

  it('Tareas: la nota de una entrega no queda como calificada', async () => {
    vi.spyOn(servicioTareasApi, 'listarTareas').mockResolvedValue([]);
    vi.spyOn(servicioTareasApi, 'listarEntregas').mockResolvedValue([]);
    vi.spyOn(servicioTareasApi, 'calificarEntrega').mockRejectedValue(noDisponible());
    render(<PantallaTareas rolActivo="DOCENTE" nombreUsuario="docente.demo" />);
    fireEvent.click(screen.getByTestId('boton-ver-entregas-tar-demo-1'));
    // Las notas en edición se preparan cuando responde la consulta de entregas
    await waitFor(() => expect(servicioTareasApi.listarEntregas).toHaveBeenCalled());
    await Promise.resolve();
    fireEvent.change(await screen.findByTestId('input-nota-entrega-ent-demo-1'), { target: { value: '9' } });
    fireEvent.click(screen.getByTestId('boton-calificar-entrega-ent-demo-1'));

    const modal = screen.getByTestId('modal-entregas-docente');
    expect(await within(modal).findByTestId('aviso-error-modal-entregas')).toHaveTextContent(/no se guardó/i);
    expect(screen.queryByTestId('aviso-exito-tareas')).not.toBeInTheDocument();
    expect(within(modal).queryByText('CALIFICADA')).not.toBeInTheDocument();
  });

  it('Parámetros: muestra el error y no sube la versión', async () => {
    vi.spyOn(servicioParametrosApi, 'listarParametros').mockResolvedValue([]);
    vi.spyOn(servicioParametrosApi, 'actualizarParametro').mockRejectedValue(noDisponible());
    render(<PantallaParametros />);
    fireEvent.click(screen.getByTestId('boton-guardar-ponderaciones'));

    expect(await screen.findByTestId('aviso-error-parametros')).toHaveTextContent(/No se guardaron los cambios.*503/i);
    expect(screen.queryByTestId('aviso-exito-parametros')).not.toBeInTheDocument();
    expect(screen.getByTestId('version-parametro-ponderaciones')).toHaveTextContent('v1');
  });

  it('Asistencia: guarda lo que puede, deja pendiente lo demás y dice cuánto se guardó', async () => {
    vi.spyOn(servicioAsistenciaApi, 'listarAsistencias').mockResolvedValue([]);
    vi.spyOn(servicioAsistenciaApi, 'guardarAsistencia')
      .mockImplementationOnce((s) =>
        Promise.resolve({ ...s, id: 'a-1', justificacion: null, estadoJustificacion: null, version: 1 } as RegistroAsistencia),
      )
      .mockRejectedValueOnce(noDisponible());
    render(<PantallaAsistencia />);
    await screen.findByTestId(`tarjeta-asistencia-${MATR_ANA}`);
    fireEvent.click(screen.getByTestId('boton-todos-presentes'));
    fireEvent.click(screen.getByTestId('boton-guardar-asistencia'));

    expect(await screen.findByTestId('aviso-error-asistencia')).toHaveTextContent(/Se guardaron 1 de 2.*Simulado Bruno.*503/i);
    expect(screen.queryByTestId('aviso-exito-asistencia')).not.toBeInTheDocument();
    const ana = screen.getByTestId(`tarjeta-asistencia-${MATR_ANA}`);
    expect(ana).toHaveTextContent('Simulada Ana');
    expect(ana).not.toHaveTextContent('Pendiente de guardar');
    expect(screen.getByTestId(`tarjeta-asistencia-${MATR_BRUNO}`)).toHaveTextContent('Pendiente de guardar');
  });

  it('Comportamiento: muestra el error y la evaluación sigue sin guardar', async () => {
    vi.spyOn(servicioComportamientoApi, 'listarComportamientos').mockResolvedValue([]);
    vi.spyOn(servicioComportamientoApi, 'guardarComportamiento').mockRejectedValue(noDisponible());
    render(<PantallaComportamiento />);
    fireEvent.click(await screen.findByTestId('boton-aplicar-siempre'));
    fireEvent.click(screen.getByTestId('boton-guardar-comportamiento'));

    expect(await screen.findByTestId('aviso-error-comportamiento')).toHaveTextContent(/No se guardó.*503/i);
    expect(screen.queryByTestId('aviso-exito-comportamiento')).not.toBeInTheDocument();
    expect(screen.getByTestId(`tarjeta-comportamiento-${MATR_ANA}`)).toHaveTextContent('Sin guardar');
  });
});

describe('Se envían los identificadores reales del servidor', () => {
  it('Asistencia: lista el curso con la asignación real y la fecha de hoy, y la guarda con ella', async () => {
    const listar = vi.spyOn(servicioAsistenciaApi, 'listarAsistencias').mockResolvedValue([]);
    const guardar = vi.spyOn(servicioAsistenciaApi, 'guardarAsistencia').mockRejectedValue(noDisponible());
    render(<PantallaAsistencia />);

    expect(await screen.findByTestId(`estado-actual-${MATR_ANA}`)).toHaveTextContent('Sin registrar');
    expect(screen.getByTestId('contador-presentes')).toHaveTextContent('0');
    const hoy = fechaDentroDelAnio(null);
    expect(listar).toHaveBeenCalledTimes(1);
    expect(listar).toHaveBeenCalledWith({ asignacionId: ASIGNACION, fecha: hoy });

    fireEvent.click(screen.getByTestId(`btn-estado-${MATR_ANA}-ATRASO`));
    fireEvent.click(screen.getByTestId('boton-guardar-asistencia'));
    await waitFor(() =>
      expect(guardar).toHaveBeenCalledWith(
        expect.objectContaining({ asignacionId: ASIGNACION, matriculaId: MATR_ANA, fecha: hoy, estado: 'ATRASO', version: 0 }),
      ),
    );
  });

  it('Asistencia: sin asignación para esa materia lo dice y vacía la lista', async () => {
    vi.spyOn(servicioAsistenciaApi, 'listarAsistencias').mockResolvedValue([]);
    render(<PantallaAsistencia />);
    await screen.findByTestId(`tarjeta-asistencia-${MATR_ANA}`);
    fireEvent.change(screen.getByTestId('select-materia-asistencia'), { target: { value: LENGUA } });

    expect(await screen.findByTestId('aviso-error-carga-asistencia')).toHaveTextContent(/No tienes asignada esa materia/i);
    expect(screen.queryByTestId(`tarjeta-asistencia-${MATR_ANA}`)).not.toBeInTheDocument();
  });

  it('la fecha inicial es hoy, o el extremo del año lectivo si hoy queda fuera', () => {
    const anio = { inicio: '2026-09-01', fin: '2027-06-30' };
    expect(fechaDentroDelAnio(anio, new Date(2026, 11, 27))).toBe('2026-12-27');
    expect(fechaDentroDelAnio(anio, new Date(2026, 4, 15))).toBe('2026-09-01');
    expect(fechaDentroDelAnio(anio, new Date(2027, 7, 1))).toBe('2027-06-30');
  });

  it('Comportamiento: usa la matrícula real y crea con versión 0', async () => {
    vi.spyOn(servicioComportamientoApi, 'listarComportamientos').mockResolvedValue([]);
    const guardar = vi.spyOn(servicioComportamientoApi, 'guardarComportamiento').mockRejectedValue(noDisponible());
    render(<PantallaComportamiento />);
    fireEvent.click(await screen.findByTestId('boton-aplicar-siempre'));
    fireEvent.click(screen.getByTestId('boton-guardar-comportamiento'));

    await waitFor(() =>
      expect(guardar).toHaveBeenCalledWith(expect.objectContaining({ id: undefined, matriculaId: MATR_ANA, trimestre: 1, version: 0 })),
    );
    expect(calificarTareasApi.estudiantes).toHaveBeenCalledWith(ASIGNACION);
    expect(screen.queryByTestId('tarjeta-comportamiento-matr-1')).not.toBeInTheDocument();
  });
});

describe('Libreta: manda la nota del servidor', () => {
  const registro: RegistroCalificacion = {
    id: 'cal-1',
    matriculaId: MATR_ANA,
    estudianteId: 'est-ana',
    nombreEstudiante: 'Simulada Ana',
    materiaId: MATEMATICA,
    periodoId: PERIODO,
    bloque1: [8],
    bloque2: [8],
    refuerzo: null,
    proyecto: 10,
    examen: 9,
    // Con 60/20/20 son 8.60; con 70/15/15 serían 8.45
    notaFinal: 8.6,
    cualitativo: 'B+',
    version: 1,
  };

  beforeEach(() => {
    vi.spyOn(servicioParametrosApi, 'listarParametros').mockResolvedValue([
      { id: 'p-1', clave: 'ponderaciones_calificaciones', valor: { aportes: 60, proyecto: 20, examen: 20, minimoAprobacion: 7 }, version: 2 },
    ]);
    vi.spyOn(servicioCalificacionesApi, 'listarLibreta').mockImplementation(({ materiaId }) =>
      materiaId === MATEMATICA
        ? Promise.resolve([registro])
        : Promise.reject(new ErrorHttpApi(404, 'SIN_ASIGNACION', 'No tienes asignada esa materia en ese curso.')),
    );
  });

  it('muestra la nota guardada y, al editar, previsualiza con las ponderaciones del colegio', async () => {
    render(<PantallaLibretaCalificaciones />);
    expect(await screen.findByTestId('nota-final-est-ana')).toHaveTextContent('8.60');
    await waitFor(() => expect(screen.getByTestId('comp-70-est-ana')).toHaveTextContent('4.80'));

    fireEvent.change(screen.getByLabelText('Simulada Ana - Examen'), { target: { value: '10' } });
    expect(screen.getByTestId('nota-final-est-ana')).toHaveTextContent('8.80');
  });

  it('sin poder leer las ponderaciones conserva la nota del servidor y lo avisa', async () => {
    vi.spyOn(servicioParametrosApi, 'listarParametros').mockRejectedValue(noDisponible());
    render(<PantallaLibretaCalificaciones />);
    expect(await screen.findByTestId('nota-final-est-ana')).toHaveTextContent('8.60');
    expect(await screen.findByTestId('aviso-ponderaciones-libreta')).toBeInTheDocument();
  });

  it('al pasar a una materia sin asignación no quedan las notas de la anterior', async () => {
    render(<PantallaLibretaCalificaciones />);
    await screen.findByTestId('nota-final-est-ana');
    fireEvent.change(screen.getByLabelText('Asignatura'), { target: { value: LENGUA } });

    expect(await screen.findByTestId('aviso-error-guardado')).toHaveTextContent('No tienes asignada');
    expect(screen.queryByTestId('nota-final-est-ana')).not.toBeInTheDocument();
  });

  it('una respuesta lenta de la materia anterior no pisa a la actual', async () => {
    let responder: (r: RegistroCalificacion[]) => void = () => undefined;
    vi.spyOn(servicioCalificacionesApi, 'listarLibreta').mockImplementation(({ materiaId }) =>
      materiaId === MATEMATICA
        ? new Promise((resolve) => {
            responder = resolve;
          })
        : Promise.resolve([{ ...registro, estudianteId: 'est-lengua', materiaId: LENGUA }]),
    );
    render(<PantallaLibretaCalificaciones />);
    await waitFor(() => expect(servicioCalificacionesApi.listarLibreta).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Asignatura'), { target: { value: LENGUA } });
    await screen.findByTestId('nota-final-est-lengua');
    responder([registro]);
    await Promise.resolve();
    await waitFor(() => expect(screen.getByTestId('nota-final-est-lengua')).toBeInTheDocument());
    expect(screen.queryByTestId('nota-final-est-ana')).not.toBeInTheDocument();
  });
});
