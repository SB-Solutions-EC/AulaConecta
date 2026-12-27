import { describe, expect, it, vi } from 'vitest';
import { ServicioCalificacionesApi } from './calificacionesApi';
import { ErrorHttpApi, type ClienteHttp } from './clienteHttp';

const ASIG = { id: 'asig-1', cursoId: 'curso-1', materiaId: 'mat-1' };
const ESTUDIANTES = [
  { matriculaId: 'matr-1', estudiante: { id: 'est-1', nombres: 'Camila', apellidos: 'Inventado Ruiz' } },
  { matriculaId: 'matr-2', estudiante: { id: 'est-2', nombres: 'Ana', apellidos: 'Simulada Torres' } },
];
const CAL_CAMILA = {
  id: 'cal-1',
  asignacionId: 'asig-1',
  matriculaId: 'matr-1',
  trimestre: 2,
  aportesBloque1: [5, 6],
  aportesBloque2: [4],
  refuerzo: null,
  notaProyecto: 6,
  notaExamen: 5,
  notaFinal: 5.13,
  cualitativo: 'C-',
  version: 3,
};

function clienteSimulado(put = vi.fn()) {
  const get = vi.fn().mockImplementation((ruta: string) => {
    if (ruta.endsWith('/asignaciones')) return Promise.resolve([ASIG]);
    if (ruta.endsWith('/cursos')) return Promise.resolve([{ id: 'curso-1', anioLectivoId: 'anio-1' }]);
    if (ruta.includes('/periodos')) return Promise.resolve([{ id: 'per-1', numero: 1 }, { id: 'per-2', numero: 2 }]);
    if (ruta.includes('/estudiantes')) return Promise.resolve(ESTUDIANTES);
    if (ruta.includes('/calificaciones')) return Promise.resolve([CAL_CAMILA]);
    return Promise.reject(new Error(`ruta inesperada ${ruta}`));
  });
  return { cliente: { get, put } as unknown as ClienteHttp, get, put };
}

const solicitud = (extra: object = {}) => ({
  matriculaId: 'matr-1',
  materiaId: 'mat-1',
  periodoId: 'per-2',
  bloque1: [8, null, 9, null, null],
  bloque2: [7, null, null, null, null],
  refuerzo: null,
  proyecto: 8,
  examen: 7.5,
  version: 3,
  ...extra,
});

describe('ServicioCalificacionesApi contra el contrato real (RF-17, RF-18)', () => {
  it('traduce curso + materia + periodo a asignación + trimestre y lista a todo el curso', async () => {
    const { cliente, get } = clienteSimulado();
    const registros = await new ServicioCalificacionesApi(cliente).listarLibreta({ cursoId: 'curso-1', materiaId: 'mat-1', periodoId: 'per-2' });

    expect(get).toHaveBeenCalledWith('/api/academico/calificaciones?asignacionId=asig-1&trimestre=2');
    expect(registros).toHaveLength(2);
    expect(registros[0]).toMatchObject({ id: 'cal-1', nombreEstudiante: 'Inventado Ruiz Camila', bloque1: [5, 6], proyecto: 6, examen: 5, notaFinal: 5.13, cualitativo: 'C-', version: 3 });
    // Ana aún no tiene notas: aparece vacía con versión 0
    expect(registros[1]).toMatchObject({ id: '', nombreEstudiante: 'Simulada Torres Ana', bloque1: [], proyecto: null, examen: null, notaFinal: null, version: 0 });
  });

  it('sin la materia asignada en ese curso avisa con un mensaje claro', async () => {
    const { cliente } = clienteSimulado();
    await expect(new ServicioCalificacionesApi(cliente).listarLibreta({ cursoId: 'otro', materiaId: 'mat-1', periodoId: 'per-1' })).rejects.toThrow(
      'No tienes asignada esa materia en ese curso.',
    );
  });

  it('guarda cada estudiante con PUT /calificaciones, sin celdas vacías en los aportes', async () => {
    const put = vi.fn().mockResolvedValue({ ...CAL_CAMILA, aportesBloque1: [8, 9], aportesBloque2: [7], notaProyecto: 8, notaExamen: 7.5, version: 4 });
    const { cliente } = clienteSimulado(put);
    const api = new ServicioCalificacionesApi(cliente);
    await api.listarLibreta({ cursoId: 'curso-1', materiaId: 'mat-1', periodoId: 'per-2' });

    const guardados = await api.guardarLote([solicitud()]);

    expect(put).toHaveBeenCalledWith('/api/academico/calificaciones', {
      asignacionId: 'asig-1',
      matriculaId: 'matr-1',
      trimestre: 2,
      aportesBloque1: [8, 9],
      aportesBloque2: [7],
      refuerzo: null,
      notaProyecto: 8,
      notaExamen: 7.5,
      version: 3,
    });
    expect(guardados[0]).toMatchObject({ nombreEstudiante: 'Inventado Ruiz Camila', version: 4 });
  });

  it('si falta el examen, una versión vieja o el servidor no responde, guarda lo demás y explica a quién no', async () => {
    const put = vi
      .fn()
      .mockRejectedValueOnce(new ErrorHttpApi(409, 'CONFLICTO_VERSION', 'Versión vieja'))
      .mockResolvedValueOnce({ ...CAL_CAMILA, matriculaId: 'matr-2', version: 1 });
    const { cliente } = clienteSimulado(put);
    const api = new ServicioCalificacionesApi(cliente);
    await api.listarLibreta({ cursoId: 'curso-1', materiaId: 'mat-1', periodoId: 'per-2' });

    const error = (await api
      .guardarLote([solicitud(), solicitud({ matriculaId: 'matr-2', version: 0 }), solicitud({ matriculaId: 'matr-2', examen: null })])
      .then(
        () => null,
        (e: unknown) => e,
      )) as ErrorHttpApi & { guardados: unknown[] };

    expect(error).toBeInstanceOf(ErrorHttpApi);
    expect(error.message).toMatch(/Se guardaron 1 de 3/);
    expect(error.message).toMatch(/Inventado Ruiz Camila: otra persona la cambió/);
    expect(error.message).toMatch(/Simulada Torres Ana: falta la nota del examen/);
    expect(error.guardados).toHaveLength(1);
    expect(put).toHaveBeenCalledTimes(2);
  });

  it('sin haber cargado la libreta no envía nada y pide recargar', async () => {
    const put = vi.fn();
    const { cliente } = clienteSimulado(put);
    await expect(new ServicioCalificacionesApi(cliente).guardarLote([solicitud()])).rejects.toThrow(/recarga la libreta/);
    expect(put).not.toHaveBeenCalled();
  });
});
