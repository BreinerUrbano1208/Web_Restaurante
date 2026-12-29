import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Personalizacion, Producto } from '../../modelo/api/types';
import { claveDe, extraDe, vacia } from '../../modelo/reglas/personalizar';

/** Una línea del carrito. "extra" = lo que el cliente quitó o eligió (sabor, adiciones…). */
export interface Linea {
  producto: Producto;
  cantidad: number;
  extra?: Personalizacion | null;
}

export const claveLinea = (l: Linea) => claveDe(l.producto.id, l.extra);
export const precioLinea = (l: Linea) => l.producto.price + extraDe(l.extra);

interface Ctx {
  lineas: Linea[];
  /** Unidades de ese producto en el carrito (sumando todas sus versiones). */
  cantidadDe: (id: number) => number;
  /** ¿Todas las unidades de ese producto van sin cambios? */
  soloSimpleDe: (id: number) => boolean;
  /** Cambia la cantidad de la versión sin cambios del producto. */
  poner: (p: Producto, cantidad: number) => void;
  /** Suma unidades de una versión (con o sin personalización). */
  agregarLinea: (p: Producto, cantidad: number, extra?: Personalizacion | null) => void;
  /** Cambia lo que lleva una línea (editar): queda en el mismo lugar; si queda igual a otra, se juntan. */
  reemplazarLinea: (
    clave: string,
    p: Producto,
    cantidad: number,
    extra?: Personalizacion | null,
  ) => void;
  /** Cambia la cantidad de una línea por su clave. */
  cambiarLinea: (clave: string, cantidad: number) => void;
  vaciar: () => void;
  total: number;
  unidades: number;
}

const CLAVE = 'restapp.carrito';
const CarritoCtx = createContext<Ctx | null>(null);

export function CarritoProvider({ children }: { children: ReactNode }) {
  const [lineas, setLineas] = useState<Linea[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(CLAVE) || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem(CLAVE, JSON.stringify(lineas));
  }, [lineas]);

  const valor = useMemo<Ctx>(() => {
    const cambiarLinea = (clave: string, cantidad: number) =>
      setLineas((ls) =>
        cantidad <= 0
          ? ls.filter((l) => claveLinea(l) !== clave)
          : ls.map((l) =>
              claveLinea(l) === clave ? { ...l, cantidad: Math.min(cantidad, 99) } : l,
            ),
      );

    const agregarLinea = (p: Producto, cantidad: number, extra?: Personalizacion | null) =>
      setLineas((ls) => {
        const e = vacia(extra) ? null : extra!;
        const clave = claveDe(p.id, e);
        const i = ls.findIndex((l) => claveLinea(l) === clave);

        if (i < 0)
          return cantidad > 0
            ? [...ls, { producto: p, cantidad: Math.min(cantidad, 99), extra: e }]
            : ls;

        const copia = [...ls];
        const n = Math.min(99, copia[i].cantidad + cantidad);
        if (n <= 0) return ls.filter((_, k) => k !== i);
        copia[i] = { ...copia[i], producto: p, cantidad: n };
        return copia;
      });

    const reemplazarLinea = (
      clave: string,
      p: Producto,
      cantidad: number,
      extra?: Personalizacion | null,
    ) =>
      setLineas((ls) => {
        const i = ls.findIndex((l) => claveLinea(l) === clave);
        const e = vacia(extra) ? null : extra!;

        const nueva: Linea = {
          producto: p,
          cantidad: Math.min(Math.max(cantidad, 1), 99),
          extra: e,
        };
        if (i < 0) return [...ls, nueva];
        const otra = ls.findIndex((l, k) => k !== i && claveLinea(l) === claveLinea(nueva));

        if (otra >= 0) {
          const copia = [...ls];

          copia[otra] = {
            ...copia[otra],
            cantidad: Math.min(99, copia[otra].cantidad + nueva.cantidad),
          };
          return copia.filter((_, k) => k !== i);
        }

        const copia = [...ls];
        copia[i] = nueva;
        return copia;
      });

    return {
      lineas,
      reemplazarLinea,
      cantidadDe: (id) =>
        lineas.filter((l) => l.producto.id === id).reduce((s, l) => s + l.cantidad, 0),
      soloSimpleDe: (id) => lineas.every((l) => l.producto.id !== id || vacia(l.extra)),
      poner: (p, cantidad) =>
        setLineas((ls) => {
          const clave = String(p.id);
          const resto = ls.filter((l) => claveLinea(l) !== clave);
          if (cantidad <= 0) return resto;
          const i = ls.findIndex((l) => claveLinea(l) === clave);
          const nueva = { producto: p, cantidad: Math.min(cantidad, 99), extra: null };
          if (i < 0) return [...ls, nueva];
          const copia = [...ls];
          copia[i] = nueva;
          return copia;
        }),
      agregarLinea,
      cambiarLinea,
      vaciar: () => setLineas([]),
      total: lineas.reduce((s, l) => s + precioLinea(l) * l.cantidad, 0),
      unidades: lineas.reduce((s, l) => s + l.cantidad, 0),
    };
  }, [lineas]);

  return <CarritoCtx.Provider value={valor}>{children}</CarritoCtx.Provider>;
}

export function useCarrito() {
  const c = useContext(CarritoCtx);
  if (!c) throw new Error('useCarrito fuera de CarritoProvider');
  return c;
}
