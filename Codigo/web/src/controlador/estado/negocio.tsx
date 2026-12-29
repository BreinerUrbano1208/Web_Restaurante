import { createContext, useContext, type ReactNode } from 'react';
import { publico } from '../../modelo/api/endpoints';
import type { Negocio } from '../../modelo/api/types';
import { useDatos } from '../hooks/hooks';

// Datos públicos del restaurante (nombre, si está abierto, medios de pago). Se refrescan cada minuto.
const NegocioCtx = createContext<{ negocio: Negocio | null; recargar: () => void }>({
  negocio: null,
  recargar: () => {},
});

export function NegocioProvider({ children }: { children: ReactNode }) {
  const { datos, recargar } = useDatos(publico.negocio, 60_000);
  return <NegocioCtx.Provider value={{ negocio: datos, recargar }}>{children}</NegocioCtx.Provider>;
}

export const useNegocio = () => useContext(NegocioCtx);
