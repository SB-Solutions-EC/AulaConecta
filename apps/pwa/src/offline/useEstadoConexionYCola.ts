import { useCallback, useEffect, useState } from 'react';
import {
  eliminarCambioDeCola,
  listarCambiosPendientes,
  suscribirColaCambios,
  type CambioEnCola,
} from './colaCambios';

/**
 * Mantiene sincronizada la lista de cambios pendientes en la cola local cifrada.
 */
export function useEstadoConexionYCola(activo: boolean) {
  const [cambiosPendientes, setCambiosPendientes] = useState<CambioEnCola[]>(
    [],
  );

  const recargarCola = useCallback(async () => {
    if (!activo) {
      setCambiosPendientes([]);
      return;
    }
    try {
      const lista = await listarCambiosPendientes();
      setCambiosPendientes(lista);
    } catch {
      setCambiosPendientes([]);
    }
  }, [activo]);

  useEffect(() => {
    recargarCola().catch(() => undefined);
    if (!activo) {
      return undefined;
    }
    return suscribirColaCambios(() => {
      recargarCola().catch(() => undefined);
    });
  }, [activo, recargarCola]);

  const descartarCambio = useCallback(async (operationId: string) => {
    await eliminarCambioDeCola(operationId);
  }, []);

  return {
    cambiosPendientes,
    descartarCambio,
    recargarCola,
  };
}
