import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Producto } from '../api/types';

export interface Linea { producto: Producto; cantidad: number }

interface Ctx {
  lineas: Linea[];
  cantidadDe: (id: number) => number;
  poner: (p: Producto, cantidad: number) => void;
  vaciar: () => void;
  total: number;
  unidades: number;
}

const CLAVE = 'restapp.carrito';
const CarritoCtx = createContext<Ctx | null>(null);

export function CarritoProvider({ children }: { children: ReactNode }) {
  const [lineas, setLineas] = useState<Linea[]>(() => {
    try { return JSON.parse(localStorage.getItem(CLAVE) || '[]'); } catch { return []; }
  });

  useEffect(() => { localStorage.setItem(CLAVE, JSON.stringify(lineas)); }, [lineas]);

  const valor = useMemo<Ctx>(() => ({
    lineas,
    cantidadDe: (id) => lineas.find((l) => l.producto.id === id)?.cantidad ?? 0,
    poner: (p, cantidad) => setLineas((ls) => {
      const resto = ls.filter((l) => l.producto.id !== p.id);
      if (cantidad <= 0) return resto;
      const i = ls.findIndex((l) => l.producto.id === p.id);
      const nueva = { producto: p, cantidad: Math.min(cantidad, 99) };
      if (i < 0) return [...ls, nueva];
      const copia = [...ls];
      copia[i] = nueva;
      return copia;
    }),
    vaciar: () => setLineas([]),
    total: lineas.reduce((s, l) => s + l.producto.price * l.cantidad, 0),
    unidades: lineas.reduce((s, l) => s + l.cantidad, 0),
  }), [lineas]);

  return <CarritoCtx.Provider value={valor}>{children}</CarritoCtx.Provider>;
}

export function useCarrito() {
  const c = useContext(CarritoCtx);
  if (!c) throw new Error('useCarrito fuera de CarritoProvider');
  return c;
}
