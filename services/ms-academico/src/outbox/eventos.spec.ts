import { describe, expect, it, vi } from 'vitest';
import {
  construirEventos,
  cruzaPromedioBajo,
  emitirFaltaRegistrada,
  emitirPromedioBajoSiCruza,
  normalizarVariable,
  periodoDeFecha,
  TIPO_FALTA_REGISTRADA,
  TIPO_PROMEDIO_BAJO,
} from './eventos';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const dia = (texto: string): Date => new Date(`${texto}T00:00:00Z`);

const base = { estudianteId: 'est-1', periodo: '2026-2027-T1', estudiante: 'Ana Pérez', materia: 'Matemática', docente: 'Rosa Mora' };
const rep = (id: string, nombre: string) => ({ id, nombre });

function txFalso(opciones: { representantes?: { id: string; nombres: string; apellidos: string }[]; periodos?: { numero: number; fechaInicio: Date; fechaFin: Date }[] } = {}) {
  const creadas: { id: string; tipo: string; payload: Record<string, string> }[] = [];
  const tx = {
    matricula: { findUniqueOrThrow: vi.fn().mockResolvedValue({ estudiante: { id: 'est-1', nombres: 'Ana', apellidos: 'Pérez' } }) },
    asignacion: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({ docente: { nombres: 'Rosa', apellidos: 'Mora' }, materia: { nombre: 'Matemática' }, curso: { anioLectivoId: 'anio-1', anioLectivo: { nombre: '2026-2027' } } }),
    },
    representacion: {
      findMany: vi.fn().mockResolvedValue((opciones.representantes ?? []).map((representante) => ({ representante }))),
    },
    periodo: { findMany: vi.fn().mockResolvedValue(opciones.periodos ?? []) },
    outbox: { createMany: vi.fn(async ({ data }: { data: typeof creadas }) => void creadas.push(...data)) },
  };
  return { tx: tx as never, creadas, mocks: tx };
}

describe('normalizarVariable', () => {
  it('colapsa espacios, recorta y respeta el máximo de 100', () => {
    expect(normalizarVariable('  Ana    María \t Pérez\n')).toBe('Ana María Pérez');
    expect(normalizarVariable('a'.repeat(150))).toHaveLength(100);
  });

  it('quita enlaces, correos, notas y números largos (RNF-05)', () => {
    expect(normalizarVariable('Ana https://ejemplo.test/x?a=1 Pérez')).toBe('Ana Pérez');
    expect(normalizarVariable('Ana www.ejemplo.test Pérez')).toBe('Ana Pérez');
    expect(normalizarVariable('Ana ana@ejemplo.test Pérez')).toBe('Ana Pérez');
    expect(normalizarVariable('Ana 6,5 Pérez')).toBe('Ana Pérez');
    expect(normalizarVariable(`Ana ${'1'.repeat(8)} Pérez`)).toBe('Ana Pérez');
  });

  it('quita caracteres de control y de formato', () => {
    expect(normalizarVariable('Ana\u202EPérez\u0007')).toBe('Ana Pérez');
  });

  it('devuelve null si no queda nada', () => {
    expect(normalizarVariable('   ')).toBeNull();
    expect(normalizarVariable('7,5')).toBeNull();
  });
});

describe('cruzaPromedioBajo', () => {
  it.each([
    [null, 6.99, true],
    [7, 6.5, true],
    [8.5, 0, true],
    [6.5, 5, false],
    [null, 7, false],
    [null, 9, false],
    [8, null, false],
    [null, null, false],
  ])('anterior %s, nueva %s -> %s', (anterior, nueva, esperado) => {
    expect(cruzaPromedioBajo(anterior, nueva)).toBe(esperado);
  });
});

describe('periodoDeFecha', () => {
  const periodos = [
    { numero: 1, fechaInicio: dia('2026-09-01'), fechaFin: dia('2026-11-30') },
    { numero: 2, fechaInicio: dia('2026-12-01'), fechaFin: dia('2027-02-28') },
  ];

  it('elige el trimestre que contiene la fecha', () => {
    expect(periodoDeFecha(periodos, '2026-09-01')).toBe(1);
    expect(periodoDeFecha(periodos, '2026-12-15')).toBe(2);
  });

  it('en un hueco entre trimestres usa el último que ya empezó', () => {
    expect(periodoDeFecha([periodos[0], { ...periodos[1], fechaInicio: dia('2027-01-10') }], '2026-12-20')).toBe(1);
  });

  it('sin trimestre que ya haya empezado devuelve null', () => {
    expect(periodoDeFecha(periodos, '2026-08-15')).toBeNull();
    expect(periodoDeFecha([], '2026-09-10')).toBeNull();
  });
});

describe('construirEventos', () => {
  it('promedio_bajo: un evento por representante con el cuerpo exacto del contrato', () => {
    const filas = construirEventos(TIPO_PROMEDIO_BAJO, base, [rep('r1', 'Luis Gómez'), rep('r2', 'María Ruiz')], {});

    expect(filas).toHaveLength(2);
    expect(filas[0].id).toMatch(UUID);
    expect(filas[0].id).not.toBe(filas[1].id);
    expect(filas.map((fila) => fila.tipo)).toEqual([TIPO_PROMEDIO_BAJO, TIPO_PROMEDIO_BAJO]);
    expect(filas[0].payload).toEqual({
      estudianteId: 'est-1',
      representanteId: 'r1',
      periodo: '2026-2027-T1',
      representante: 'Luis Gómez',
      estudiante: 'Ana Pérez',
      materia: 'Matemática',
      docente: 'Rosa Mora',
    });
    expect(filas[1].payload).toMatchObject({ representanteId: 'r2', representante: 'María Ruiz' });
  });

  it('falta_registrada: agrega fecha dd/mm/aaaa y dia aaaa-mm-dd', () => {
    const [fila] = construirEventos(TIPO_FALTA_REGISTRADA, base, [rep('r1', 'Luis Gómez')], { dia: '2026-10-05' });

    expect(fila.payload).toEqual({
      estudianteId: 'est-1',
      representanteId: 'r1',
      periodo: '2026-2027-T1',
      representante: 'Luis Gómez',
      estudiante: 'Ana Pérez',
      materia: 'Matemática',
      docente: 'Rosa Mora',
      fecha: '05/10/2026',
      dia: '2026-10-05',
    });
  });

  it('sin representantes no hay eventos', () => {
    expect(construirEventos(TIPO_PROMEDIO_BAJO, base, [], {})).toEqual([]);
  });

  it('omite el evento cuyo nombre no queda válido y conserva los demás', () => {
    const filas = construirEventos(TIPO_PROMEDIO_BAJO, base, [rep('r1', '   '), rep('r2', 'María Ruiz')], {});

    expect(filas.map((fila) => fila.payload.representanteId)).toEqual(['r2']);
  });

  it('omite todo si el periodo no cumple el formato', () => {
    expect(construirEventos(TIPO_PROMEDIO_BAJO, { ...base, periodo: 'año lectivo/T1' }, [rep('r1', 'Luis Gómez')], {})).toEqual([]);
  });

  it('normaliza las variables antes de escribir', () => {
    const [fila] = construirEventos(TIPO_PROMEDIO_BAJO, { ...base, materia: 'Lengua    y\nLiteratura' }, [rep('r1', 'Luis  Gómez')], {});

    expect(fila.payload).toMatchObject({ materia: 'Lengua y Literatura', representante: 'Luis Gómez' });
  });
});

describe('emitirPromedioBajoSiCruza', () => {
  const representantes = [{ id: 'r1', nombres: 'Luis', apellidos: 'Gómez' }, { id: 'r2', nombres: 'María', apellidos: 'Ruiz' }];
  const datos = { matriculaId: 'm1', asignacionId: 'a1', trimestre: 1 };

  it('escribe un evento por representante cuando la nota baja de 7', async () => {
    const { tx, creadas } = txFalso({ representantes });

    await emitirPromedioBajoSiCruza(tx, { ...datos, anterior: null, nueva: 6.5 });

    expect(creadas).toHaveLength(2);
    expect(creadas[0]).toMatchObject({ tipo: TIPO_PROMEDIO_BAJO, payload: { periodo: '2026-2027-T1', estudiante: 'Ana Pérez', materia: 'Matemática', representante: 'Luis Gómez' } });
  });

  it('nunca incluye la nota en el evento', async () => {
    const { tx, creadas } = txFalso({ representantes });

    await emitirPromedioBajoSiCruza(tx, { ...datos, anterior: 8, nueva: 6.25 });

    expect(JSON.stringify(creadas)).not.toMatch(/6[.,]25/);
  });

  it('no consulta ni escribe si la nota ya estaba baja o no es baja', async () => {
    const { tx, mocks } = txFalso({ representantes });

    await emitirPromedioBajoSiCruza(tx, { ...datos, anterior: 6, nueva: 5 });
    await emitirPromedioBajoSiCruza(tx, { ...datos, anterior: null, nueva: 8 });

    expect(mocks.outbox.createMany).not.toHaveBeenCalled();
    expect(mocks.matricula.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it('sin representantes no escribe nada', async () => {
    const { tx, mocks } = txFalso();

    await emitirPromedioBajoSiCruza(tx, { ...datos, anterior: null, nueva: 3 });

    expect(mocks.outbox.createMany).not.toHaveBeenCalled();
  });
});

describe('emitirFaltaRegistrada', () => {
  const representantes = [{ id: 'r1', nombres: 'Luis', apellidos: 'Gómez' }];
  const periodos = [{ numero: 2, fechaInicio: dia('2026-12-01'), fechaFin: dia('2027-02-28') }];

  it('resuelve el trimestre por la fecha y escribe el evento', async () => {
    const { tx, creadas } = txFalso({ representantes, periodos });

    await emitirFaltaRegistrada(tx, { matriculaId: 'm1', asignacionId: 'a1', fecha: '2026-12-10' });

    expect(creadas).toHaveLength(1);
    expect(creadas[0].payload).toMatchObject({ periodo: '2026-2027-T2', fecha: '10/12/2026', dia: '2026-12-10' });
  });

  it('si no se puede determinar el trimestre no escribe nada', async () => {
    const { tx, mocks } = txFalso({ representantes, periodos });

    await emitirFaltaRegistrada(tx, { matriculaId: 'm1', asignacionId: 'a1', fecha: '2026-08-01' });

    expect(mocks.outbox.createMany).not.toHaveBeenCalled();
  });
});
