import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { ClienteIdentidad } from '../identidad/cliente-identidad';
import { ServicioPersonas } from './personas.service';
import { SolicitudPersona } from './solicitudes.dto';

// Pruebas unitarias de ServicioPersonas con Prisma y ms-identidad simulados (sin base de datos ni red).
// El comportamiento contra PostgreSQL real está en test/personas-*.e2e.spec.ts.

const ID = '7d3f2a10-5b6c-4e8f-9a1b-2c3d4e5f6a7b';
const ADMIN: UsuarioToken = { id: 'cuenta-admin', roles: ['ADMIN'], debeCambiarClave: false };
const ESTUDIANTE: UsuarioToken = { id: 'cuenta-estudiante', roles: ['ESTUDIANTE'], debeCambiarClave: false };

const personaGuardada = { id: ID, usuarioId: ID, tipo: 'DOCENTE', nombres: 'Prueba', apellidos: 'Ficticia', area: 'Matemática', version: 1 };
// La cédula de prueba se arma en tiempo de ejecución: nunca queda un número con forma de cédula en el código
const CEDULA = ['99', '1', '0000000', '0'].join(''); // provincia 99: no existe

function solicitud(cambios: Partial<SolicitudPersona> = {}): SolicitudPersona {
  return Object.assign(new SolicitudPersona(), { id: ID, tipo: 'DOCENTE', nombres: 'Prueba', apellidos: 'Ficticia', cedula: CEDULA, area: 'Matemática', ...cambios });
}

function crearDobles() {
  const prisma = {
    persona: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    representacion: { findMany: vi.fn().mockResolvedValue([]) },
  };
  const identidad = {
    crearCuenta: vi.fn().mockResolvedValue({
      id: ID,
      nombreUsuario: 'prueba.ficticia',
      roles: ['DOCENTE'],
      estado: 'ACTIVO',
      debeCambiarClave: true,
      claveTemporal: 'temporal-de-prueba',
      claveTemporalVence: '2026-12-31T00:00:00.000Z',
    }),
  };
  const servicio = new ServicioPersonas(prisma as unknown as PrismaService, identidad as unknown as ClienteIdentidad);
  return { prisma, identidad, servicio };
}

async function errorDe(promesa: Promise<unknown>): Promise<ExcepcionApi> {
  const error = await promesa.then(() => undefined, (e: unknown) => e);
  expect(error).toBeInstanceOf(ExcepcionApi);
  return error as ExcepcionApi;
}

describe('ServicioPersonas', () => {
  let dobles: ReturnType<typeof crearDobles>;

  beforeEach(() => {
    dobles = crearDobles();
  });

  describe('crear', () => {
    it('crea la cuenta en ms-identidad SIN la cédula y devuelve la clave temporal en credenciales', async () => {
      dobles.prisma.persona.findFirst.mockResolvedValue(null);
      dobles.prisma.persona.create.mockResolvedValue(personaGuardada);

      const creada = await dobles.servicio.crear(solicitud());

      expect(dobles.identidad.crearCuenta).toHaveBeenCalledWith({ id: ID, nombres: 'Prueba', apellidos: 'Ficticia', roles: ['DOCENTE'] });
      expect(JSON.stringify(dobles.identidad.crearCuenta.mock.calls)).not.toContain(CEDULA);
      expect(dobles.prisma.persona.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ usuarioId: ID, cedula: CEDULA }) }));
      expect(creada.credenciales).toEqual({ nombreUsuario: 'prueba.ficticia', claveTemporal: 'temporal-de-prueba', claveTemporalVence: '2026-12-31T00:00:00.000Z' });
      expect(JSON.stringify(creada)).not.toContain(CEDULA);
    });

    it('con una cédula ya registrada responde 409 y NO crea la cuenta', async () => {
      dobles.prisma.persona.findFirst.mockResolvedValue({ id: 'otra' });

      const error = await errorDe(dobles.servicio.crear(solicitud()));

      expect(error.getStatus()).toBe(409);
      expect(dobles.identidad.crearCuenta).not.toHaveBeenCalled();
      expect(dobles.prisma.persona.create).not.toHaveBeenCalled();
    });

    it('solo guarda el área de los docentes', async () => {
      dobles.prisma.persona.findFirst.mockResolvedValue(null);
      dobles.prisma.persona.create.mockResolvedValue({ ...personaGuardada, tipo: 'ESTUDIANTE', area: null });

      await dobles.servicio.crear(solicitud({ tipo: 'ESTUDIANTE', area: 'Matemática' }));

      expect(dobles.prisma.persona.create.mock.calls[0][0].data.area).toBeNull();
    });

    it('si ms-identidad falla no guarda la persona', async () => {
      dobles.prisma.persona.findFirst.mockResolvedValue(null);
      dobles.identidad.crearCuenta.mockRejectedValue(new ExcepcionApi(503, 'IDENTIDAD_NO_DISPONIBLE', 'No disponible.'));

      const error = await errorDe(dobles.servicio.crear(solicitud()));

      expect(error.getStatus()).toBe(503);
      expect(dobles.prisma.persona.create).not.toHaveBeenCalled();
    });
  });

  describe('listar', () => {
    it('el personal ve a todos: no se limita por círculo', async () => {
      dobles.prisma.persona.findMany.mockResolvedValue([personaGuardada]);

      await dobles.servicio.listar({ tipo: 'DOCENTE' }, ADMIN);

      const consulta = dobles.prisma.persona.findMany.mock.calls[0][0];
      expect(consulta.where.AND).toEqual([{ activo: true }, { tipo: 'DOCENTE' }]);
    });

    it('el estudiante solo ve su círculo, calculado con el usuario del token', async () => {
      dobles.prisma.persona.findMany.mockResolvedValueOnce([{ id: 'yo', tipo: 'ESTUDIANTE' }]).mockResolvedValueOnce([]);

      await dobles.servicio.listar({}, ESTUDIANTE);

      expect(dobles.prisma.persona.findMany.mock.calls[0][0].where).toEqual({ usuarioId: 'cuenta-estudiante' });
      expect(dobles.prisma.persona.findMany.mock.calls[1][0].where.AND).toContainEqual({ id: { in: ['yo'] } });
    });
  });

  describe('obtener', () => {
    it('devuelve la persona activa', async () => {
      dobles.prisma.persona.findFirst.mockResolvedValue(personaGuardada);

      await expect(dobles.servicio.obtener(ID, ADMIN)).resolves.toEqual(personaGuardada);
      expect(dobles.prisma.persona.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: ID, activo: true } }));
    });

    it('404 si no existe o está dada de baja', async () => {
      dobles.prisma.persona.findFirst.mockResolvedValue(null);

      expect((await errorDe(dobles.servicio.obtener(ID, ADMIN))).getStatus()).toBe(404);
    });

    it('404 (no 403) si está fuera del círculo: no se puede averiguar quién existe', async () => {
      dobles.prisma.persona.findMany.mockResolvedValue([{ id: 'yo', tipo: 'ESTUDIANTE' }]);

      expect((await errorDe(dobles.servicio.obtener(ID, ESTUDIANTE))).getStatus()).toBe(404);
      expect(dobles.prisma.persona.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('actualizar', () => {
    it('actualiza con la versión vigente y la incrementa', async () => {
      dobles.prisma.persona.findFirst.mockResolvedValue({ tipo: 'DOCENTE' });
      dobles.prisma.persona.updateMany.mockResolvedValue({ count: 1 });
      dobles.prisma.persona.findUniqueOrThrow.mockResolvedValue({ ...personaGuardada, nombres: 'Nuevo', version: 2 });

      const actualizada = await dobles.servicio.actualizar(ID, { nombres: 'Nuevo', version: 1 });

      expect(dobles.prisma.persona.updateMany).toHaveBeenCalledWith({ where: { id: ID, activo: true, version: 1 }, data: { nombres: 'Nuevo', version: { increment: 1 } } });
      expect(actualizada.version).toBe(2);
    });

    it('409 si otro la cambió antes (la versión ya no coincide)', async () => {
      dobles.prisma.persona.findFirst.mockResolvedValue({ tipo: 'DOCENTE' });
      dobles.prisma.persona.updateMany.mockResolvedValue({ count: 0 });

      expect((await errorDe(dobles.servicio.actualizar(ID, { apellidos: 'Otro', version: 1 }))).getStatus()).toBe(409);
    });

    it('400 sin ningún cambio, sin tocar la base', async () => {
      expect((await errorDe(dobles.servicio.actualizar(ID, { version: 1 }))).getStatus()).toBe(400);
      expect(dobles.prisma.persona.findFirst).not.toHaveBeenCalled();
    });

    it('400 si se pone área a quien no es docente', async () => {
      dobles.prisma.persona.findFirst.mockResolvedValue({ tipo: 'ESTUDIANTE' });

      expect((await errorDe(dobles.servicio.actualizar(ID, { area: 'Lengua', version: 1 }))).getStatus()).toBe(400);
      expect(dobles.prisma.persona.updateMany).not.toHaveBeenCalled();
    });

    it('404 si no existe', async () => {
      dobles.prisma.persona.findFirst.mockResolvedValue(null);

      expect((await errorDe(dobles.servicio.actualizar(ID, { nombres: 'Nuevo', version: 1 }))).getStatus()).toBe(404);
    });
  });

  describe('desactivar', () => {
    it('hace una baja lógica (activo = false), nunca un DELETE', async () => {
      dobles.prisma.persona.updateMany.mockResolvedValue({ count: 1 });

      await dobles.servicio.desactivar(ID);

      expect(dobles.prisma.persona.updateMany).toHaveBeenCalledWith({ where: { id: ID, activo: true }, data: { activo: false, version: { increment: 1 } } });
    });

    it('404 si no existe o ya estaba dada de baja', async () => {
      dobles.prisma.persona.updateMany.mockResolvedValue({ count: 0 });

      expect((await errorDe(dobles.servicio.desactivar(ID))).getStatus()).toBe(404);
    });
  });
});
