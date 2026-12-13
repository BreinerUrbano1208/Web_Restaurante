import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { publico } from '../api/endpoints';
import type { Personalizacion, Producto } from '../api/types';
import { Agregado, CarritoLateral, DetalleProducto } from '../components/Tienda';
import { useDatos } from '../lib/hooks';
import { exigeEleccion } from '../lib/personalizar';
import { armarTienda, type Tienda } from '../lib/tienda';
import { useCarrito } from './carrito';

interface Ctx {
  tienda: Tienda | null;
  error: string | null;
  recargar: () => void;
  /** Abre la ventana con el detalle del producto. */
  ver: (p: Producto) => void;
  /** Agrega al pedido y muestra la ventana de "¡Agregado!". Si hay que elegir algo (ej. el sabor), abre el detalle. */
  agregar: (p: Producto, n?: number, extra?: Personalizacion | null) => void;
  abrirCarrito: () => void;
}

const TiendaCtx = createContext<Ctx | null>(null);

// Un solo lugar carga el menú y maneja las ventanas de compra, para que se vean igual en toda la web.
export function TiendaProvider({ children }: { children: ReactNode }) {
  const { datos, error, recargar } = useDatos(publico.productos, 120_000);
  const carrito = useCarrito();
  const tienda = useMemo(() => (datos ? armarTienda(datos) : null), [datos]);
  const [viendo, setViendo] = useState<Producto | null>(null);
  const [agregado, setAgregado] = useState<{ p: Producto; n: number; extra?: Personalizacion | null } | null>(null);
  const [cajon, setCajon] = useState(false);

  const agregar = useCallback((p: Producto, n = 1, extra?: Personalizacion | null) => {
    if (extra === undefined && exigeEleccion(p)) { setViendo(p); return; }
    carrito.agregarLinea(p, n, extra);
    setViendo(null);
    setAgregado({ p, n, extra });
  }, [carrito]);

  const valor = useMemo<Ctx>(() => ({
    tienda, error, recargar: () => { recargar(); },
    ver: setViendo, agregar, abrirCarrito: () => { setAgregado(null); setCajon(true); },
  }), [tienda, error, recargar, agregar]);

  return (
    <TiendaCtx.Provider value={valor}>
      {children}
      {viendo && <DetalleProducto key={viendo.id} p={viendo} cerrar={() => setViendo(null)} />}
      {agregado && <Agregado p={agregado.p} n={agregado.n} extra={agregado.extra} cerrar={() => setAgregado(null)} />}
      {cajon && <CarritoLateral cerrar={() => setCajon(false)} />}
    </TiendaCtx.Provider>
  );
}

export function useTienda() {
  const c = useContext(TiendaCtx);
  if (!c) throw new Error('useTienda fuera de TiendaProvider');
  return c;
}
