import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { publico } from '../../modelo/api/endpoints';
import type { Personalizacion, Producto } from '../../modelo/api/types';
import { avisar } from '../../vista/componentes/comunes/Avisos';
import { CarritoLateral, DetalleProducto } from '../../vista/componentes/tienda/Tienda';
import { useDatos } from '../hooks/hooks';
import { exigeEleccion } from '../../modelo/reglas/personalizar';
import { armarTienda, type Tienda } from '../../modelo/reglas/tienda';
import { useCarrito, type Linea } from './carrito';
import { useSesion } from './sesion';
import { useLocation, useNavigate } from 'react-router-dom';
import { despuesDeCerrar } from '../navegador/atras';

interface Ctx {
  tienda: Tienda | null;
  error: string | null;
  recargar: () => void;
  /** Abre la ventana con el detalle del producto. */
  ver: (p: Producto) => void;
  /** Agrega al pedido y avisa con un mensaje corto. Si hay que elegir algo (ej. el sabor), abre el detalle.
   *  Las sugerencias ("¿Le sumas algo?") salen al final, cuando el cliente toca Ordenar en el carrito. */
  agregar: (p: Producto, n?: number, extra?: Personalizacion | null) => void;
  abrirCarrito: () => void;
  /** Abre la ventana del producto para cambiar lo que ya está en el pedido. */
  editar: (l: Linea) => void;
}

const TiendaCtx = createContext<Ctx | null>(null);

// Un solo lugar carga el menú y maneja las ventanas de compra, para que se vean igual en toda la web.
export function TiendaProvider({ children }: { children: ReactNode }) {
  const { datos, error, recargar } = useDatos(publico.productos, 120_000);
  const carrito = useCarrito();
  const { sesion } = useSesion();
  const ir = useNavigate();
  const { pathname, search } = useLocation();
  const tienda = useMemo(() => (datos ? armarTienda(datos) : null), [datos]);
  const [viendo, setViendo] = useState<Producto | null>(null);
  const [editando, setEditando] = useState<Linea | null>(null);
  const [cajon, setCajon] = useState(false);

  const agregar = useCallback(
    (p: Producto, n = 1, extra?: Personalizacion | null) => {
      if (!sesion) {
        setViendo(null);
        avisar('Entra a tu cuenta para armar tu pedido', 'info');
        // Si había una ventana abierta, primero se quita su entrada del historial (así "atrás" desde Entrar vuelve al menú).
        const desde = pathname + search;
        despuesDeCerrar(() => ir('/entrar', { state: { desde } }));
        return;
      }

      if (extra === undefined && exigeEleccion(p)) {
        setViendo(p);
        return;
      }

      carrito.agregarLinea(p, n, extra);
      setViendo(null);
      avisar(`${p.title} agregado a tu pedido`);
    },
    [carrito, sesion, ir, pathname, search],
  );

  const valor = useMemo<Ctx>(
    () => ({
      tienda,
      error,
      recargar: () => {
        recargar();
      },
      ver: setViendo,
      agregar,
      abrirCarrito: () => setCajon(true),
      editar: setEditando,
    }),
    [tienda, error, recargar, agregar],
  );

  return (
    <TiendaCtx.Provider value={valor}>
      {children}
      {viendo && <DetalleProducto key={viendo.id} p={viendo} cerrar={() => setViendo(null)} />}
      {editando && (
        <DetalleProducto
          key={'ed-' + editando.producto.id}
          p={editando.producto}
          editar={editando}
          cerrar={() => setEditando(null)}
        />
      )}
      {cajon && <CarritoLateral cerrar={() => setCajon(false)} />}
    </TiendaCtx.Provider>
  );
}

export function useTienda() {
  const c = useContext(TiendaCtx);
  if (!c) throw new Error('useTienda fuera de TiendaProvider');
  return c;
}
