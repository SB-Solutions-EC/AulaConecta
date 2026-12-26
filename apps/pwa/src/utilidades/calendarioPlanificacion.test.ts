import { describe, expect, it } from 'vitest';
import type { Planificacion } from '../api/planificacionesApi';
import {
  construirEventosDesdeActividadesEstudiante,
  construirEventosDesdePlanificaciones,
  construirGrillaMensual,
  desplazarMes,
  filtrarEventosCalendario,
  formatearNombreMes,
  obtenerClaveMes,
  obtenerMesInicial,
} from './calendarioPlanificacion';

const PLAN_APROBADA_CON_SEMANAS: Planificacion = {
  id: 'plan-1',
  asignacionId: 'asig-mat',
  unidad: 1,
  titulo: 'Ecuaciones lineales',
  estado: 'APROBADA',
  datosInformativos: {
    cursoNombre: '8vo EGB A',
    materiaNombre: 'Matemática',
    trimestre: 1,
    fechaInicio: '2026-12-01',
    fechaFin: '2026-12-18',
    objetivoAprendizaje: 'Resolver ecuaciones de primer grado.',
    ejesTransversales: 'Razonamiento lógico',
    estandarAprendizaje: 'E.M.4.1',
    adaptacionesDua: '',
  },
  semanas: [
    {
      id: 'sem-2',
      planificacionId: 'plan-1',
      numero: 2,
      inicio: '2026-12-07',
      fin: '2026-12-11',
      contenido: {
        destrezas: 'Despeje de incógnitas',
        experiencia: 'Juego',
        reflexion: 'Preguntas',
        conceptualizacion: 'Reglas',
        aplicacion: 'Taller grupal',
        recursos: 'Pizarra',
        indicadoresEvaluacion: 'Resuelve problemas',
      },
      version: 1,
    },
    {
      id: 'sem-1',
      planificacionId: 'plan-1',
      numero: 1,
      inicio: '2026-12-01',
      fin: '2026-12-04',
      contenido: {
        destrezas: 'Igualdades numéricas',
        experiencia: 'Balanza',
        reflexion: 'Diálogo',
        conceptualizacion: 'Propiedades',
        aplicacion: 'Ejercicios base',
        recursos: 'Cuaderno',
        indicadoresEvaluacion: 'Identifica igualdades',
      },
      version: 1,
    },
  ],
  version: 2,
};

const PLAN_BORRADOR_SIN_SEMANAS: Planificacion = {
  id: 'plan-2',
  asignacionId: 'asig-len',
  unidad: 2,
  titulo: 'Textos argumentativos',
  estado: 'BORRADOR',
  datosInformativos: {
    materiaNombre: 'Lengua y Literatura',
    fechaInicio: '2026-12-14',
    fechaFin: '2026-12-20',
    objetivoAprendizaje: 'Redactar ensayos cortos.',
    ejesTransversales: 'Comunicación',
    estandarAprendizaje: 'E.LL.4.2',
    adaptacionesDua: '',
  },
  version: 1,
};

describe('calendarioPlanificacion', () => {
  it('genera eventos solo de planificaciones aprobadas por defecto y ordena semanas', () => {
    const eventos = construirEventosDesdePlanificaciones([
      PLAN_APROBADA_CON_SEMANAS,
      PLAN_BORRADOR_SIN_SEMANAS,
    ]);

    expect(eventos).toHaveLength(2);
    expect(eventos[0]).toMatchObject({
      titulo: 'Semana 1 — Ecuaciones lineales',
      materia: 'Matemática',
      curso: '8vo EGB A',
      fechaInicio: '2026-12-01',
      fechaFin: '2026-12-04',
      semanaNumero: 1,
      resumen: 'Igualdades numéricas',
      estadoPlanificacion: 'APROBADA',
    });
    expect(eventos[1].semanaNumero).toBe(2);
  });

  it('incluye borradores y planificaciones sin semanas cuando soloAprobadas es false', () => {
    const eventos = construirEventosDesdePlanificaciones(
      [PLAN_APROBADA_CON_SEMANAS, PLAN_BORRADOR_SIN_SEMANAS],
      { soloAprobadas: false },
    );

    expect(eventos).toHaveLength(3);
    expect(eventos[2]).toMatchObject({
      titulo: 'Unidad 2 — Textos argumentativos',
      materia: 'Lengua y Literatura',
      fechaInicio: '2026-12-14',
      fechaFin: '2026-12-20',
      estadoPlanificacion: 'BORRADOR',
    });
  });

  it('convierte actividades del estudiante y filtra por materia y tipo', () => {
    const eventos = construirEventosDesdeActividadesEstudiante([
      {
        id: 'a2',
        titulo: 'Prueba de lectura',
        tipo: 'PRUEBA',
        materia: 'Lengua y Literatura',
        fechaEntrega: '2026-12-15',
      },
      {
        id: 'a1',
        titulo: 'Taller de fracciones',
        tipo: 'TAREA',
        materia: 'Matemática',
        fechaEntrega: '2026-12-10',
        entregada: true,
      },
    ]);

    expect(eventos.map((e) => e.id)).toEqual(['act-a1', 'act-a2']);
    expect(
      filtrarEventosCalendario(eventos, { materia: 'Matemática' }),
    ).toHaveLength(1);
    expect(filtrarEventosCalendario(eventos, { tipo: 'PRUEBA' })).toHaveLength(
      1,
    );
    expect(
      filtrarEventosCalendario(eventos, { materia: 'TODAS', tipo: 'TODOS' }),
    ).toHaveLength(2);
  });

  it('maneja desplazamiento de meses en bordes de año y formateo en español', () => {
    expect(obtenerClaveMes('2026-12-18T10:00:00Z')).toBe('2026-12');
    expect(desplazarMes('2026-12', 1)).toBe('2027-01');
    expect(desplazarMes('2026-01', -1)).toBe('2025-12');
    expect(formatearNombreMes('2026-12')).toBe('Diciembre 2026');
    expect(formatearNombreMes('2027-01')).toBe('Enero 2027');
    expect(formatearNombreMes('invalido')).toBe('invalido');
    expect(
      obtenerMesInicial([], new Date(2026, 10, 5)),
    ).toBe('2026-11');
  });

  it('construye la grilla mensual lunes a domingo asignando eventos multi-día', () => {
    const eventos = construirEventosDesdePlanificaciones([
      PLAN_APROBADA_CON_SEMANAS,
    ]);
    expect(obtenerMesInicial(eventos)).toBe('2026-12');

    const grilla = construirGrillaMensual('2026-12', eventos);
    expect(grilla.length % 7).toBe(0);

    // 1 de diciembre de 2026 es martes -> lunes 30 de noviembre debe aparecer fuera del mes actual
    expect(grilla[0]).toMatchObject({
      fechaIso: '2026-11-30',
      numeroDia: 30,
      enMesActual: false,
    });

    const dia2 = grilla.find((d) => d.fechaIso === '2026-12-02');
    const dia5 = grilla.find((d) => d.fechaIso === '2026-12-05');
    expect(dia2?.enMesActual).toBe(true);
    expect(dia2?.eventos).toHaveLength(1);
    expect(dia2?.eventos[0].semanaNumero).toBe(1);
    expect(dia5?.eventos).toHaveLength(0);

    expect(construirGrillaMensual('invalido', eventos)).toEqual([]);
  });
});
