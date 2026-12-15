import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';
import { ExcepcionApi } from '../comun/excepcion-api';
import { Prisma } from '../generado/prisma/client';
import { ClienteIdentidad, RolCuenta } from '../identidad/cliente-identidad';
import { circuloDe } from './circulo';
import { FiltroPersonas, LIMITE_LISTADO, SolicitudActualizarPersona, SolicitudPersona, TipoPersona } from './solicitudes.dto';

// Docentes, estudiantes y representantes (RF-02, RF-04, RF-05, T1110-M). La cuenta vive en ms-identidad
// y se enlaza 1 a 1 por persona.usuario_id. La cédula nunca sale de esta base: ni hacia ms-identidad
// (CR-02) ni en una respuesta (RNF-04).

export interface Persona {
  id: string;
  usuarioId: string | null;
  tipo: TipoPersona;
  nombres: string;
  apellidos: string;
  area: string | null;
  version: number;
}

/** Respuesta del alta: la clave temporal llega SOLO aquí, para que la secretaría la entregue (CR-02). */
export interface PersonaCreada extends Persona {
  credenciales: { nombreUsuario: string; claveTemporal?: string; claveTemporalVence?: string };
}

/** Resultado de un alta en lote: la persona creada, o el error de esa fila. */
export type ResultadoAlta = { persona: PersonaCreada } | { error: unknown };

/** Cuentas que se piden a la vez a ms-identidad */
const LOTE_CUENTAS = 10;
/** Personas que se escriben en la base con un solo INSERT */
const LOTE_ESCRITURA = 100;

const seleccion = { id: true, usuarioId: true, tipo: true, nombres: true, apellidos: true, area: true, version: true } as const;

const yaRegistrada = (): ExcepcionApi => new ExcepcionApi(409, 'CONFLICTO', 'La persona ya está registrada.');
// La misma respuesta si no existe, si está dada de baja o si no se puede ver: no se puede averiguar quién está registrado
const noEncontrada = (): ExcepcionApi => new ExcepcionApi(404, 'NO_ENCONTRADO', 'La persona no existe.');

@Injectable()
export class ServicioPersonas {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identidad: ClienteIdentidad,
  ) {}

  async crear(solicitud: SolicitudPersona): Promise<PersonaCreada> {
    const id = solicitud.id ?? randomUUID();
    // Se revisa antes de crear la cuenta para no dejar cuentas sin persona en ms-identidad
    const existente = await this.prisma.persona.findFirst({ where: { OR: [{ id }, { cedula: solicitud.cedula }] }, select: { id: true } });
    if (existente) {
      throw yaRegistrada();
    }
    // ms-identidad genera el nombre de usuario y la clave temporal; la cuenta usa el mismo UUID que la persona
    const cuenta = await this.identidad.crearCuenta({
      id,
      nombres: solicitud.nombres,
      apellidos: solicitud.apellidos,
      roles: [solicitud.tipo as RolCuenta],
    });
    const persona = await this.prisma.persona.create({
      data: {
        id,
        usuarioId: cuenta.id,
        tipo: solicitud.tipo,
        cedula: solicitud.cedula,
        nombres: solicitud.nombres,
        apellidos: solicitud.apellidos,
        area: solicitud.tipo === 'DOCENTE' ? (solicitud.area ?? null) : null,
      },
      select: seleccion,
    });
    // La clave temporal no se guarda en ms-academico: solo pasa en esta respuesta
    return {
      ...persona,
      credenciales: { nombreUsuario: cuenta.nombreUsuario, claveTemporal: cuenta.claveTemporal, claveTemporalVence: cuenta.claveTemporalVence },
    };
  }

  /**
   * Alta de varias personas (importación de la nómina, RF-04). Una sola consulta revisa las cédulas ya registradas
   * y cada grupo se escribe con un solo INSERT. Las cuentas siguen una por una en ms-identidad (con pocas a la vez).
   * Devuelve un resultado por posición: la persona creada o el error de esa fila.
   */
  async crearLote(solicitudes: SolicitudPersona[]): Promise<ResultadoAlta[]> {
    const resultados: ResultadoAlta[] = [];
    const registradas = await this.prisma.persona.findMany({
      where: { cedula: { in: solicitudes.map((s) => s.cedula) } },
      select: { cedula: true },
    });
    const cedulasRegistradas = new Set(registradas.map((p) => p.cedula));
    const pendientes: number[] = [];
    solicitudes.forEach((solicitud, indice) => {
      if (cedulasRegistradas.has(solicitud.cedula)) {
        resultados[indice] = { error: yaRegistrada() };
      } else {
        pendientes.push(indice);
      }
    });

    for (let i = 0; i < pendientes.length; i += LOTE_CUENTAS) {
      // Cada cuenta lleva el mismo UUID que su persona (como en crear)
      const cuentas = await Promise.all(
        pendientes.slice(i, i + LOTE_CUENTAS).map(async (indice) => {
          const id = randomUUID();
          const solicitud = solicitudes[indice];
          try {
            const cuenta = await this.identidad.crearCuenta({ id, nombres: solicitud.nombres, apellidos: solicitud.apellidos, roles: [solicitud.tipo as RolCuenta] });
            return { indice, id, cuenta, error: undefined };
          } catch (error) {
            return { indice, id, cuenta: undefined, error };
          }
        }),
      );

      const listas: typeof cuentas = [];
      for (const cuenta of cuentas) {
        if (cuenta.cuenta) {
          listas.push(cuenta);
        } else {
          resultados[cuenta.indice] = { error: cuenta.error };
        }
      }
      for (let j = 0; j < listas.length; j += LOTE_ESCRITURA) {
        const grupo = listas.slice(j, j + LOTE_ESCRITURA);
        const datos = grupo.map(({ indice, id, cuenta }) => {
          const solicitud = solicitudes[indice];
          return {
            id,
            usuarioId: cuenta!.id,
            tipo: solicitud.tipo,
            cedula: solicitud.cedula,
            nombres: solicitud.nombres,
            apellidos: solicitud.apellidos,
            area: solicitud.tipo === 'DOCENTE' ? (solicitud.area ?? null) : null,
          };
        });
        try {
          await this.prisma.persona.createMany({ data: datos });
          grupo.forEach(({ indice, id, cuenta }, k) => {
            const datosPersona = datos[k];
            resultados[indice] = {
              persona: {
                id,
                usuarioId: datosPersona.usuarioId,
                tipo: datosPersona.tipo,
                nombres: datosPersona.nombres,
                apellidos: datosPersona.apellidos,
                area: datosPersona.area,
                version: 1,
                credenciales: { nombreUsuario: cuenta!.nombreUsuario, claveTemporal: cuenta!.claveTemporal, claveTemporalVence: cuenta!.claveTemporalVence },
              },
            };
          });
        } catch (error) {
          // Las cuentas de este grupo ya existen en ms-identidad sin persona: el error se devuelve por fila
          for (const { indice } of grupo) {
            resultados[indice] = { error };
          }
        }
      }
    }
    return resultados;
  }

  /**
   * El personal del colegio ve a todos. El estudiante ve su círculo: él mismo, sus representantes;
   * el representante ve a sus representados, a sí mismo y a los demás representantes de esos estudiantes
   * (T1111-M). La identidad sale únicamente del token.
   */
  async listar(filtro: FiltroPersonas, usuario: UsuarioToken): Promise<Persona[]> {
    const condiciones: Prisma.PersonaWhereInput[] = [{ activo: true }];
    const circulo = await circuloDe(this.prisma, usuario);
    if (circulo) {
      condiciones.push({ id: { in: circulo.personas } });
    }
    if (filtro.tipo) {
      condiciones.push({ tipo: filtro.tipo });
    }
    if (filtro.q) {
      condiciones.push({
        OR: [{ nombres: { contains: filtro.q, mode: 'insensitive' } }, { apellidos: { contains: filtro.q, mode: 'insensitive' } }],
      });
    }
    // El id al final hace que el orden sea total: las páginas no se repiten ni se saltan personas
    return this.prisma.persona.findMany({
      where: { AND: condiciones },
      select: seleccion,
      orderBy: [{ apellidos: 'asc' }, { nombres: 'asc' }, { id: 'asc' }],
      skip: filtro.desde ?? 0,
      take: filtro.limite ?? LIMITE_LISTADO,
    });
  }

  /** Una persona por id, con la misma regla de visibilidad que el listado. */
  async obtener(id: string, usuario: UsuarioToken): Promise<Persona> {
    const circulo = await circuloDe(this.prisma, usuario);
    if (circulo && !circulo.personas.includes(id)) {
      throw noEncontrada();
    }
    const persona = await this.prisma.persona.findFirst({ where: { id, activo: true }, select: seleccion });
    if (!persona) {
      throw noEncontrada();
    }
    return persona;
  }

  /** Corrige nombres, apellidos o área con bloqueo optimista por versión. */
  async actualizar(id: string, solicitud: SolicitudActualizarPersona): Promise<Persona> {
    const { version, ...cambios } = solicitud;
    if (Object.values(cambios).every((valor) => valor === undefined)) {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'Envía al menos nombres, apellidos o area.');
    }
    const actual = await this.prisma.persona.findFirst({ where: { id, activo: true }, select: { tipo: true } });
    if (!actual) {
      throw noEncontrada();
    }
    if (cambios.area !== undefined && actual.tipo !== 'DOCENTE') {
      throw new ExcepcionApi(400, 'DATOS_INVALIDOS', 'Solo los docentes tienen área.');
    }
    const { count } = await this.prisma.persona.updateMany({
      where: { id, activo: true, version },
      data: { ...cambios, version: { increment: 1 } },
    });
    if (count === 0) {
      throw new ExcepcionApi(409, 'CONFLICTO', 'La persona cambió mientras la editabas: vuelve a cargarla.');
    }
    return this.prisma.persona.findUniqueOrThrow({ where: { id }, select: seleccion });
  }

  /**
   * Baja lógica: la persona deja de aparecer, pero se conserva con sus matrículas, asignaciones y notas
   * (historial académico). Su cuenta en ms-identidad se desactiva aparte.
   */
  async desactivar(id: string): Promise<void> {
    const { count } = await this.prisma.persona.updateMany({ where: { id, activo: true }, data: { activo: false, version: { increment: 1 } } });
    if (count === 0) {
      throw noEncontrada();
    }
  }
}
