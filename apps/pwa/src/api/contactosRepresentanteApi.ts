import { clienteHttp, type ClienteHttp } from './clienteHttp';
import type {
  ContactoConsentimiento,
  FiltroContactosConsentimiento,
  SolicitudCrearContactoConsentimiento,
} from './consentimientoApi';

export type MotivoPlantilla =
  | 'CONFIRMACION_AUTORIZACION'
  | 'PROMEDIO_BAJO'
  | 'FALTA_SIN_JUSTIFICAR'
  | 'TAREA_BAJA';

export interface PlantillaAviso {
  id: string;
  codigo: MotivoPlantilla;
  texto: string;
  nombreMeta?: string | null;
  activa: boolean;
  version: number;
}

export interface ResultadoNormalizacionWhatsapp {
  valido: boolean;
  normalizado: string;
  error: string | null;
}

const PREFIJO_ECUADOR = '+593';
const REGEX_SEPARADORES = /[ \-().]/g;
const REGEX_E164 = /^\+[1-9]\d{7,14}$/;
const REGEX_CELULAR_ECUADOR_LOCAL = /^09\d{8}$/;
const REGEX_CELULAR_ECUADOR_E164 = /^\+5939\d{8}$/;
const REGEX_VARIABLE = /\{\{(\d+)\}\}/g;

const PATRONES_SENSIBLES: ReadonlyArray<{
  descripcion: string;
  patron: RegExp;
}> = [
  {
    descripcion: 'cédula o teléfono (7 o más dígitos seguidos)',
    patron: /\d{7,}/,
  },
  {
    descripcion: 'correo electrónico',
    patron: /\S+@\S+\.\S+/,
  },
  {
    descripcion: 'nota exacta (por ejemplo 6,5 o 8.25)',
    patron: /\d{1,2}[.,]\d{1,2}/,
  },
  {
    descripcion: 'enlace con datos en la dirección',
    patron: /https?:\/\/\S*[?&=]/,
  },
];

const RUTA_CONTACTOS = '/api/notificaciones/contactos';
const RUTA_PLANTILLAS = '/api/notificaciones/plantillas';

/**
 * Normaliza y valida un número de WhatsApp en formato internacional E.164,
 * replicando la regla del servidor (acepta celular local 09XXXXXXXX y prefijo 00;
 * exige celular para Ecuador y nunca incluye el número en el mensaje de error).
 */
export function normalizarWhatsapp(
  numero: string,
): ResultadoNormalizacionWhatsapp {
  let limpio = numero.trim().replaceAll(REGEX_SEPARADORES, '');
  if (!limpio) {
    return {
      valido: false,
      normalizado: '',
      error: 'Ingresa el número de WhatsApp con código de país.',
    };
  }
  if (REGEX_CELULAR_ECUADOR_LOCAL.test(limpio)) {
    limpio = PREFIJO_ECUADOR + limpio.slice(1);
  } else if (limpio.startsWith('00')) {
    limpio = `+${limpio.slice(2)}`;
  }

  if (!REGEX_E164.test(limpio)) {
    return {
      valido: false,
      normalizado: limpio,
      error: 'El número debe tener código de país, por ejemplo +593 9XXXXXXXX.',
    };
  }
  if (
    limpio.startsWith(PREFIJO_ECUADOR) &&
    !REGEX_CELULAR_ECUADOR_E164.test(limpio)
  ) {
    return {
      valido: false,
      normalizado: limpio,
      error: 'Un número de Ecuador debe ser celular: +593 9 y ocho dígitos.',
    };
  }
  return { valido: true, normalizado: limpio, error: null };
}

/**
 * Reemplaza marcadores {{1}}..{{n}} como texto plano para previsualizar el mensaje.
 */
export function previsualizarPlantilla(
  texto: string,
  valores: Record<number, string>,
): string {
  return texto.replaceAll(REGEX_VARIABLE, (coincidencia, grupo: string) => {
    const numero = Number(grupo);
    const reemplazo = valores[numero];
    return typeof reemplazo === 'string' && reemplazo.trim()
      ? reemplazo.trim()
      : coincidencia;
  });
}

/**
 * Detecta datos sensibles en el texto fijo de una plantilla de aviso (sin evaluar marcadores).
 */
export function detectarDatosSensiblesEnPlantilla(texto: string): string[] {
  const sinVariables = texto.replaceAll(REGEX_VARIABLE, '');
  return PATRONES_SENSIBLES.filter(({ patron }) =>
    patron.test(sinVariables),
  ).map(({ descripcion }) => descripcion);
}

/**
 * Cliente HTTP de contactos y plantillas oficiales de ms-notificaciones.
 */
export class ServicioContactosRepresentanteApi {
  private readonly cliente: ClienteHttp;

  constructor(cliente: ClienteHttp = clienteHttp) {
    this.cliente = cliente;
  }

  public listarContactos(
    filtro?: FiltroContactosConsentimiento,
  ): Promise<ContactoConsentimiento[]> {
    const params = new URLSearchParams();
    if (filtro?.representanteId?.trim()) {
      params.set('representanteId', filtro.representanteId.trim());
    }
    if (filtro?.estudianteId?.trim()) {
      params.set('estudianteId', filtro.estudianteId.trim());
    }
    const query = params.toString();
    return this.cliente.get<ContactoConsentimiento[]>(
      query ? `${RUTA_CONTACTOS}?${query}` : RUTA_CONTACTOS,
    );
  }

  public crearContacto(
    solicitud: SolicitudCrearContactoConsentimiento,
  ): Promise<ContactoConsentimiento> {
    return this.cliente.post<ContactoConsentimiento>(RUTA_CONTACTOS, solicitud);
  }

  public listarPlantillas(): Promise<PlantillaAviso[]> {
    return this.cliente.get<PlantillaAviso[]>(RUTA_PLANTILLAS);
  }
}

export const servicioContactosRepresentanteApi =
  new ServicioContactosRepresentanteApi();
