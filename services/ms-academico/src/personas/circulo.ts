import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PrismaService } from '../base-datos/prisma.service';

// Quién puede ver a quién (RNF-04, T1111-M). Se decide SOLO con el usuario del token, nunca con
// cabeceras ni parámetros. Lo usan /personas y /matriculas, así que las dos reglas no se separan.

const PERSONAL = ['ADMIN', 'SECRETARIA'];

export interface Circulo {
  /** Estudiantes cuyos datos y matrículas puede ver. */
  estudiantes: string[];
  /** Personas que puede listar: él mismo, sus estudiantes y los representantes de esos estudiantes. */
  personas: string[];
}

/** null = el personal del colegio ve a todos; si no, el círculo de la cuenta del token. */
export async function circuloDe(prisma: PrismaService, usuario: UsuarioToken): Promise<Circulo | null> {
  if (usuario.roles.some((rol) => PERSONAL.includes(rol))) {
    return null;
  }
  const propias = await prisma.persona.findMany({ where: { usuarioId: usuario.id }, select: { id: true, tipo: true } });

  const estudiantes = new Set<string>();
  if (usuario.roles.includes('ESTUDIANTE')) {
    propias.filter((p) => p.tipo === 'ESTUDIANTE').forEach((p) => estudiantes.add(p.id));
  }
  const representantes = propias.filter((p) => p.tipo === 'REPRESENTANTE' && usuario.roles.includes('REPRESENTANTE')).map((p) => p.id);
  if (representantes.length > 0) {
    const vinculos = await prisma.representacion.findMany({ where: { representanteId: { in: representantes } }, select: { estudianteId: true } });
    vinculos.forEach((v) => estudiantes.add(v.estudianteId));
  }

  const personas = new Set<string>([...propias.map((p) => p.id), ...estudiantes]);
  if (estudiantes.size > 0) {
    const vinculos = await prisma.representacion.findMany({
      where: { estudianteId: { in: [...estudiantes] } },
      select: { representanteId: true },
    });
    vinculos.forEach((v) => personas.add(v.representanteId));
  }
  return { estudiantes: [...estudiantes], personas: [...personas] };
}
