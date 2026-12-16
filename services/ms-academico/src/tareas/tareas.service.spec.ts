import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { ServicioTareas } from './tareas.service';
import { SolicitudTarea } from './solicitudes.dto';

// Pruebas unitarias de ServicioTareas con Prisma simulado (sin base de datos).
// El comportamiento contra PostgreSQL real está en test/tareas.e2e.spec.ts.

const ASIGNACION = '1f0e9d8c-7b6a-4594-8372-61504f3e2d1c';
const PERIODO = '2a1b0c9d-8e7f-4a6b-9c5d-4e3f2a1b0c9d';
const ANIO = '3b2c1d0e-9f8a-4b7c-8d6e-5f4a3b2c1d0e';
const DOCENTE: UsuarioToken = { id: 'cuenta-docente', roles: ['DOCENTE'], debeCambiarClave: false };
const ESTUDIANTE: UsuarioToken = { id: 'cuenta-estudiante', roles: ['ESTUDIANTE'], debeCambiarClave: false };
const fecha = (texto: string): Date => new Date(`${texto}T00:00:00Z`);

const asignacion = { id: ASIGNACION, cursoId: 'curso', docente: { usuarioId: 'cuenta-docente' }, curso: { anioLectivoId: ANIO } };
const periodo = { id: PERIODO, anioLectivoId: ANIO, fechaInicio: fecha('2030-09-01'), fechaFin: fecha('2030-11-30') };

function solicitud(cambios: Partial<SolicitudTarea> = {}): SolicitudTarea {
  return Object.assign(new SolicitudTarea(), {
    asignacionId: ASIGNACION,
    periodoId: PERIODO,
    tipo: 'TAREA',
    bloque: 1,
    titulo: '<b>Repaso</b>',
    fechaEntrega: '2030-10-15',
    ...cambios,
  });
}

function crearDobles() {
  const prisma = {
    asignacion: { findUnique: vi.fn().mockResolvedValue(asignacion) },
    periodo: { findUnique: vi.fn().mockResolvedValue(periodo) },
    tarea: {
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ ...data, version: 1 })),
      findMany: vi.fn().mockResolvedValue([]),
    },
    persona: { findMany: vi.fn().mockResolvedValue([]) },
    representacion: { findMany: vi.fn().mockResolvedValue([]) },
    matricula: { count: vi.fn().mockResolvedValue(0) },
  };
  return { prisma, servicio: new ServicioTareas(prisma as unknown as PrismaService) };
}

async function estadoDe(promesa: Promise<unknown>): Promise<number> {
  const error = await promesa.then(() => undefined, (e: unknown) => e);
  expect(error).toBeInstanceOf(ExcepcionApi);
  return (error as ExcepcionApi).getStatus();
}

describe('ServicioTareas', () => {
  let dobles: ReturnType<typeof crearDobles>;

  beforeEach(() => {
    dobles = crearDobles();
  });

  describe('crear', () => {
    it('guarda la tarea con el texto literal y devuelve la fecha como AAAA-MM-DD', async () => {
      const tarea = await dobles.servicio.crear(solicitud(), DOCENTE);

      const datos = dobles.prisma.tarea.create.mock.calls[0][0].data;
      expect(datos).toMatchObject({ asignacionId: ASIGNACION, periodoId: PERIODO, titulo: '<b>Repaso</b>', descripcion: null, enlaceRecurso: null });
      expect(tarea.fechaEntrega).toBe('2030-10-15');
    });

    it('403 para otro docente y para una asignación inexistente, sin consultar el trimestre', async () => {
      expect(await estadoDe(dobles.servicio.crear(solicitud(), { ...DOCENTE, id: 'otra-cuenta' }))).toBe(403);
      dobles.prisma.asignacion.findUnique.mockResolvedValue(null);
      expect(await estadoDe(dobles.servicio.crear(solicitud(), DOCENTE))).toBe(403);
      expect(dobles.prisma.periodo.findUnique).not.toHaveBeenCalled();
    });

    it('403 si la cuenta del docente no trae el rol DOCENTE en el token', async () => {
      expect(await estadoDe(dobles.servicio.crear(solicitud(), { ...DOCENTE, roles: ['REPRESENTANTE'] }))).toBe(403);
    });

    it('400 si el trimestre es de otro año lectivo', async () => {
      dobles.prisma.periodo.findUnique.mockResolvedValue({ ...periodo, anioLectivoId: 'otro-anio' });

      expect(await estadoDe(dobles.servicio.crear(solicitud(), DOCENTE))).toBe(400);
    });

    it.each([['2030-08-31'], ['2030-12-01']])('400 si la fecha %s cae fuera del trimestre', async (fechaEntrega) => {
      expect(await estadoDe(dobles.servicio.crear(solicitud({ fechaEntrega }), DOCENTE))).toBe(400);
      expect(dobles.prisma.tarea.create).not.toHaveBeenCalled();
    });

    it('acepta las fechas del primer y del último día del trimestre', async () => {
      await dobles.servicio.crear(solicitud({ fechaEntrega: '2030-09-01' }), DOCENTE);
      await dobles.servicio.crear(solicitud({ fechaEntrega: '2030-11-30' }), DOCENTE);

      expect(dobles.prisma.tarea.create).toHaveBeenCalledTimes(2);
    });

    it('409 si el id ya existe', async () => {
      dobles.prisma.tarea.count.mockResolvedValue(1);

      expect(await estadoDe(dobles.servicio.crear(solicitud({ id: ASIGNACION }), DOCENTE))).toBe(409);
    });
  });

  describe('listar', () => {
    it('el docente de la asignación ve sus tareas sin consultar matrículas', async () => {
      await dobles.servicio.listar({ asignacionId: ASIGNACION }, DOCENTE);

      expect(dobles.prisma.tarea.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { asignacionId: ASIGNACION } }));
      expect(dobles.prisma.matricula.count).not.toHaveBeenCalled();
    });

    it('el estudiante con matrícula activa en el curso las ve', async () => {
      dobles.prisma.persona.findMany.mockResolvedValue([{ id: 'yo', tipo: 'ESTUDIANTE' }]);
      dobles.prisma.matricula.count.mockResolvedValue(1);

      await dobles.servicio.listar({ asignacionId: ASIGNACION }, ESTUDIANTE);

      expect(dobles.prisma.matricula.count).toHaveBeenCalledWith({ where: { cursoId: 'curso', estudianteId: { in: ['yo'] }, estado: 'ACTIVA' } });
      expect(dobles.prisma.tarea.findMany).toHaveBeenCalled();
    });

    it('403 para un estudiante sin matrícula en el curso y para una asignación inexistente', async () => {
      dobles.prisma.persona.findMany.mockResolvedValue([{ id: 'yo', tipo: 'ESTUDIANTE' }]);
      expect(await estadoDe(dobles.servicio.listar({ asignacionId: ASIGNACION }, ESTUDIANTE))).toBe(403);

      dobles.prisma.asignacion.findUnique.mockResolvedValue(null);
      expect(await estadoDe(dobles.servicio.listar({ asignacionId: ASIGNACION }, DOCENTE))).toBe(403);
      expect(dobles.prisma.tarea.findMany).not.toHaveBeenCalled();
    });

    it('403 para el personal del colegio: el calendario es del docente y del curso', async () => {
      expect(await estadoDe(dobles.servicio.listar({ asignacionId: ASIGNACION }, { id: 'x', roles: ['ADMIN'], debeCambiarClave: false }))).toBe(403);
    });
  });
});
