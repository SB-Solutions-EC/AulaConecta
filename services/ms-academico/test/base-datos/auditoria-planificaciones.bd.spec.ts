import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
import { inject } from 'vitest';
import { PrismaClient } from '../../src/generado/prisma/client';
import {
  AuditoriaPlanificacionesService,
  type InstantaneaPlanificacion,
} from '../../src/auditoria/auditoria-planificaciones.service';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: inject('urlBaseDatos') }),
});
const auditoria = new AuditoriaPlanificacionesService(prisma);

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Auditoría de planificaciones aprobadas (RNF-09)', () => {
  it('registra la aprobación con autor y snapshots consultables', async () => {
    const planificacionId = randomUUID();
    const usuarioId = randomUUID();
    const anterior: InstantaneaPlanificacion = {
      estado: 'EN_REVISION',
      version: 3,
      documento: { titulo: 'Unidad de ecuaciones', objetivo: 'Resolver ecuaciones.' },
    };
    const nueva: InstantaneaPlanificacion = {
      estado: 'APROBADA',
      version: 4,
      documento: { titulo: 'Unidad de ecuaciones', objetivo: 'Resolver ecuaciones.' },
    };

    const registro = await auditoria.registrarCambioAprobado({
      planificacionId,
      usuarioId,
      anterior,
      nueva,
    });
    const consultados = await auditoria.consultarCambios(planificacionId);

    expect(registro).toMatchObject({
      usuarioId,
      entidad: 'PLANIFICACION',
      registroId: planificacionId,
      accion: 'APROBACION',
      valorAnterior: { estado: 'EN_REVISION', version: 3 },
      valorNuevo: { estado: 'APROBADA', version: 4 },
    });
    expect(consultados.map((evento) => evento.id)).toEqual([registro.id]);
  });

  it('registra el antes y después de cada modificación que conserva APROBADA', async () => {
    const planificacionId = randomUUID();
    const registro = await auditoria.registrarCambioAprobado({
      planificacionId,
      usuarioId: randomUUID(),
      anterior: {
        estado: 'APROBADA',
        version: 4,
        documento: { titulo: 'Unidad de ecuaciones', objetivo: 'Resolver ecuaciones.' },
      },
      nueva: {
        estado: 'APROBADA',
        version: 5,
        documento: { titulo: 'Unidad de ecuaciones', objetivo: 'Resolver ecuaciones lineales.' },
      },
    });

    expect(registro.accion).toBe('CAMBIO_APROBADA');
    expect(registro.valorAnterior).toMatchObject({
      documento: { objetivo: 'Resolver ecuaciones.' },
    });
    expect(registro.valorNuevo).toMatchObject({
      documento: { objetivo: 'Resolver ecuaciones lineales.' },
    });
  });

  it('rechaza transiciones que no son una aprobación o cambio aprobado', async () => {
    await expect(
      auditoria.registrarCambioAprobado({
        planificacionId: randomUUID(),
        usuarioId: randomUUID(),
        anterior: {
          estado: 'BORRADOR',
          version: 1,
          documento: { titulo: 'Borrador' },
        },
        nueva: {
          estado: 'APROBADA',
          version: 2,
          documento: { titulo: 'Borrador' },
        },
      }),
    ).rejects.toThrow(/requiere una aprobación/i);
  });

  it('rechaza versiones no consecutivas y cambios sin diferencias', async () => {
    const solicitudBase = {
      planificacionId: randomUUID(),
      usuarioId: randomUUID(),
      anterior: {
        estado: 'APROBADA' as const,
        version: 4,
        documento: { titulo: 'Unidad de ecuaciones' },
      },
    };

    await expect(
      auditoria.registrarCambioAprobado({
        ...solicitudBase,
        nueva: {
          estado: 'APROBADA',
          version: 6,
          documento: { titulo: 'Unidad de ecuaciones avanzadas' },
        },
      }),
    ).rejects.toThrow(/avanzar exactamente una vez/i);
    await expect(
      auditoria.registrarCambioAprobado({
        ...solicitudBase,
        nueva: {
          estado: 'APROBADA',
          version: 5,
          documento: { titulo: 'Unidad de ecuaciones' },
        },
      }),
    ).rejects.toThrow(/sin diferencias/i);
  });

  it('la base de datos impide actualizar, eliminar o vaciar la bitácora', async () => {
    const registro = await auditoria.registrarCambioAprobado({
      planificacionId: randomUUID(),
      usuarioId: randomUUID(),
      anterior: {
        estado: 'EN_REVISION',
        version: 1,
        documento: { titulo: 'Unidad de prueba' },
      },
      nueva: {
        estado: 'APROBADA',
        version: 2,
        documento: { titulo: 'Unidad de prueba' },
      },
    });

    await expect(
      prisma.auditoria.update({
        where: { id: registro.id },
        data: { accion: 'ALTERADA' },
      }),
    ).rejects.toThrow(/auditoria solo admite inserciones/i);
    await expect(prisma.auditoria.delete({ where: { id: registro.id } })).rejects.toThrow(
      /auditoria solo admite inserciones/i,
    );
    await expect(prisma.$executeRaw`TRUNCATE TABLE "auditoria"`).rejects.toThrow(
      /auditoria solo admite inserciones/i,
    );
  });
});
