import { ErrorHttpApi } from '../api/clienteHttp';

/**
 * Texto para el usuario cuando una operación no se completó. Si el servidor rechazó los datos (4xx) se muestra su
 * motivo; si falló él (5xx) o no hubo respuesta, se dice que la acción no se realizó, nunca que salió bien.
 */
export function explicarFallo(error: unknown, accion: string): string {
  if (error instanceof ErrorHttpApi) {
    if (error.estado >= 400 && error.estado < 500) {
      return `${accion} ${error.message}`;
    }
    return `${accion} El servidor no está disponible (código ${error.estado}). Intenta de nuevo en unos minutos.`;
  }
  return `${accion} No hubo respuesta del servidor; revisa tu conexión e intenta de nuevo.`;
}
