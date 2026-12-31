import { Workbox } from 'workbox-window';

export type EstadoServiceWorker =
  | 'NO_SOPORTADO'
  | 'REGISTRADO'
  | 'ACTUALIZACION_DISPONIBLE'
  | 'ERROR';

export interface ResultadoRegistroSw {
  estado: EstadoServiceWorker;
  mensaje?: string;
}

export interface OpcionesRegistroSw {
  urlScript?: string;
  alActualizacionDisponible?: () => void;
  crearWorkbox?: (urlScript: string) => Pick<
    Workbox,
    'addEventListener' | 'register' | 'messageSkipWaiting' | 'messageSW'
  >;
}

const URL_SW_POR_DEFECTO = '/sw.js';
let instanciaWorkbox: Pick<
  Workbox,
  'addEventListener' | 'register' | 'messageSkipWaiting' | 'messageSW'
> | null = null;

/**
 * Registra el Service Worker de AulaConecta mediante `workbox-window`.
 * En navegadores sin soporte devuelve `NO_SOPORTADO` sin lanzar excepciones.
 */
export async function registrarServiceWorker(
  opciones: OpcionesRegistroSw = {},
): Promise<ResultadoRegistroSw> {
  if (
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator)
  ) {
    return { estado: 'NO_SOPORTADO' };
  }

  const urlScript = opciones.urlScript ?? URL_SW_POR_DEFECTO;
  const crear =
    opciones.crearWorkbox ?? ((script: string) => new Workbox(script));

  try {
    const wb = crear(urlScript);
    instanciaWorkbox = wb;

    wb.addEventListener('waiting', () => {
      opciones.alActualizacionDisponible?.();
    });

    await wb.register();
    return { estado: 'REGISTRADO' };
  } catch (error) {
    instanciaWorkbox = null;
    const mensaje =
      error instanceof Error
        ? error.message
        : 'No se pudo registrar el Service Worker.';
    return { estado: 'ERROR', mensaje };
  }
}

/**
 * Solicita al Service Worker en espera que tome el control de inmediato.
 */
export function aplicarActualizacionSw(): boolean {
  if (!instanciaWorkbox) {
    return false;
  }
  instanciaWorkbox.messageSkipWaiting();
  return true;
}

/**
 * Envía el mensaje `BORRAR_CACHES` al Service Worker activo para limpiar Cache Storage.
 */
export async function solicitarLimpiezaCachesSw(): Promise<boolean> {
  if (instanciaWorkbox) {
    await instanciaWorkbox.messageSW({ type: 'BORRAR_CACHES' });
    return true;
  }
  if (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    navigator.serviceWorker.controller
  ) {
    navigator.serviceWorker.controller.postMessage({ type: 'BORRAR_CACHES' });
    return true;
  }
  return false;
}

/**
 * Reinicia la referencia interna de Workbox (útil para pruebas unitarias).
 */
export function reiniciarReferenciaSw(): void {
  instanciaWorkbox = null;
}
