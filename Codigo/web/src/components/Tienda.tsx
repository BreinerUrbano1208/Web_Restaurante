import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import type { Producto } from '../api/types';
import { categoria } from '../lib/categoria';
import { dinero } from '../lib/format';
import { complementos, ETIQUETAS, ingredientes, type Etiqueta } from '../lib/tienda';
import { useCarrito } from '../state/carrito';
import { useTienda } from '../state/tienda';
import { avisar } from './Avisos';
import Icono, { type NombreIcono } from './Icono';
import { Contador, Hoja, Imagen, Miniatura } from './ui';

const ICONO_ETIQUETA: Record<Etiqueta, NombreIcono> = { nuevo: 'estrella', cargado: 'fuego', compartir: 'personas' };

export function Etiquetas({ p, max = 1 }: { p: Producto; max?: number }) {
  const { tienda } = useTienda();
  const ets = tienda?.etiquetas(p).slice(0, max) ?? [];
  if (!ets.length) return null;
  return <div className="etiquetas">{ets.map((e) => <span key={e} className={`sello sello-${e}`}><Icono n={ICONO_ETIQUETA[e]} size={12} />{ETIQUETAS[e]}</span>)}</div>;
}

/** Tarjeta de producto estilo tienda: foto, sellos, nombre, precio y botón de agregar. */
export function Tarjeta({ p, i = 0, fila = false }: { p: Producto; i?: number; fila?: boolean }) {
  const { ver, agregar } = useTienda();
  const carrito = useCarrito();
  const n = carrito.cantidadDe(p.id);
  const c = categoria(p.category);
  return (
    <article className={`tarjeta-tienda tono-${c.tono} ${fila ? 'en-fila' : ''} ${n ? 'en-pedido' : ''}`} style={{ '--i': Math.min(i, 10) } as CSSProperties}>
      <button className="tarjeta-foto" onClick={() => ver(p)} aria-label={`Ver ${p.title}`}>
        <Imagen src={p.imageUrl} alt={p.title} cat={p.category} nombre={p.title} desc={p.description} />
        <Etiquetas p={p} />
        {n > 0 && <span className="lleva"><Icono n="check" size={12} /> {n} en tu pedido</span>}
      </button>
      <div className="tarjeta-info">
        <span className="tarjeta-cat">{p.category}</span>
        <button className="tarjeta-nombre" onClick={() => ver(p)}>{p.title}</button>
        {fila && p.description && <p className="tarjeta-desc">{p.description}</p>}
        <div className="tarjeta-pie">
          <strong className="precio">{dinero(p.price)}</strong>
          {n > 0
            ? <Contador valor={n} cambiar={(v) => carrito.poner(p, v)} />
            : <button className="btn-agregar" onClick={() => agregar(p)}><Icono n="mas" size={16} /> Agregar</button>}
        </div>
      </div>
    </article>
  );
}

/** Mini tarjeta para sugerencias dentro de ventanas. */
export function MiniTarjeta({ p }: { p: Producto }) {
  const carrito = useCarrito();
  const n = carrito.cantidadDe(p.id);
  return (
    <div className="mini-tarjeta">
      <Miniatura src={p.imageUrl} cat={p.category} nombre={p.title} desc={p.description} />
      <div className="mini-info"><strong>{p.title}</strong><span>{dinero(p.price)}</span></div>
      {n > 0
        ? <Contador valor={n} cambiar={(v) => carrito.poner(p, v)} />
        : <button className="agregar" aria-label={`Agregar ${p.title}`} onClick={() => { carrito.poner(p, 1); avisar(`${p.title} agregado`); }}><Icono n="mas" size={18} /></button>}
    </div>
  );
}

/** Fila horizontal deslizable con flechas (como las vitrinas de las tiendas en línea). */
export function Vitrina({ titulo, sub, icono, tono = 0, productos, verTodo, children }: {
  titulo: string; sub?: string; icono: NombreIcono; tono?: number; productos?: Producto[]; verTodo?: () => void; children?: ReactNode;
}) {
  const pista = useRef<HTMLDivElement>(null);
  const [bordes, setBordes] = useState({ ini: true, fin: false });
  const medir = () => {
    const el = pista.current; if (!el) return;
    setBordes({ ini: el.scrollLeft < 8, fin: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
  };
  useEffect(() => { medir(); }, [productos]);
  const mover = (dir: number) => pista.current?.scrollBy({ left: dir * pista.current.clientWidth * 0.85, behavior: 'smooth' });
  if (productos && !productos.length) return null;
  return (
    <section className="vitrina">
      <div className="vitrina-cabeza">
        <span className={`vitrina-ico tono-${tono}`}><Icono n={icono} size={20} /></span>
        <div><h2>{titulo}</h2>{sub && <p className="muted chico">{sub}</p>}</div>
        <div className="vitrina-acciones">
          {verTodo && <button className="btn btn-texto btn-chico" onClick={verTodo}>Ver todo <Icono n="flecha" size={16} /></button>}
          <button className="flecha-vitrina" onClick={() => mover(-1)} disabled={bordes.ini} aria-label="Anteriores"><Icono n="atras" size={18} /></button>
          <button className="flecha-vitrina" onClick={() => mover(1)} disabled={bordes.fin} aria-label="Siguientes"><Icono n="flecha" size={18} /></button>
        </div>
      </div>
      <div className="vitrina-pista" ref={pista} onScroll={medir}>
        {children ?? productos!.map((p, i) => <Tarjeta key={p.id} p={p} i={i} />)}
      </div>
    </section>
  );
}

// ---------- Ventanas ----------

export function DetalleProducto({ p, cerrar }: { p: Producto; cerrar: () => void }) {
  const { tienda, agregar, ver } = useTienda();
  const carrito = useCarrito();
  const yaTiene = carrito.cantidadDe(p.id);
  const [cant, setCant] = useState(1);
  const c = categoria(p.category);
  const ing = ingredientes(p);
  const parecidos = (tienda?.todos ?? []).filter((x) => x.category === p.category && x.id !== p.id).slice(0, 8);
  const extras = tienda ? complementos(tienda, new Set([p.id, ...carrito.lineas.map((l) => l.producto.id)]), 4) : [];

  return (
    <Hoja titulo={p.title} ancha cerrar={cerrar}
      pie={<>
        <div className="contador grande" style={{ animation: 'none' }}>
          <button type="button" onClick={() => setCant((n) => Math.max(1, n - 1))} aria-label="Quitar uno"><Icono n="menos" size={18} /></button>
          <span key={cant}>{cant}</span>
          <button type="button" onClick={() => setCant((n) => Math.min(99, n + 1))} aria-label="Agregar uno"><Icono n="mas" size={18} /></button>
        </div>
        <button className="btn btn-primario btn-grande" style={{ flex: 1 }} onClick={() => agregar(p, cant)}>
          <Icono n="carrito" size={18} /> Agregar · {dinero(p.price * cant)}
        </button>
      </>}>
      <div className="detalle-tienda">
        <div className="detalle-foto">
          <Imagen src={p.imageUrl} alt={p.title} cat={p.category} nombre={p.title} desc={p.description} className="detalle-plato" />
          <Etiquetas p={p} max={3} />
        </div>
        <div className="detalle-datos">
          <span className={`etiqueta-cat tono-${c.tono}`}><Icono n={c.icono} /> {p.category}</span>
          <strong className="detalle-precio">{dinero(p.price)}</strong>
          {yaTiene > 0 && <span className="resumen-dato"><Icono n="check" size={16} /> Ya llevas {yaTiene} en tu pedido</span>}
          {ing.length > 1 ? (
            <>
              <h3 className="detalle-sub">Lo que trae</h3>
              <div className="ingredientes">{ing.map((x, i) => <span key={i} style={{ '--i': i } as CSSProperties}>{x}</span>)}</div>
            </>
          ) : <p className="muted" style={{ lineHeight: 1.55 }}>{p.description || 'Hecho al momento, como en el parche.'}</p>}
        </div>
      </div>
      {extras.length > 0 && (
        <>
          <h3 className="detalle-sub" style={{ marginTop: 22 }}>Complétalo con</h3>
          <div className="mini-grilla">{extras.map((x) => <MiniTarjeta key={x.id} p={x} />)}</div>
        </>
      )}
      {parecidos.length > 0 && (
        <>
          <h3 className="detalle-sub" style={{ marginTop: 22 }}>También te puede gustar</h3>
          <div className="parecidos">
            {parecidos.map((x) => (
              <button key={x.id} className="parecido" onClick={() => ver(x)}>
                <Imagen src={x.imageUrl} alt={x.title} cat={x.category} nombre={x.title} desc={x.description} />
                <strong>{x.title}</strong><span>{dinero(x.price)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </Hoja>
  );
}

/** "¡Agregado a tu pedido!": confirma lo que se agregó y ofrece seguir o pagar. */
export function Agregado({ p, n, cerrar }: { p: Producto; n: number; cerrar: () => void }) {
  const { tienda, abrirCarrito } = useTienda();
  const carrito = useCarrito();
  const ir = useNavigate();
  const sugeridos = tienda ? complementos(tienda, new Set(carrito.lineas.map((l) => l.producto.id)), 3) : [];
  return (
    <Hoja titulo="¡Agregado a tu pedido!" icono="check" tono="ok" chica cerrar={cerrar}
      pie={<>
        <button className="btn btn-borde" onClick={abrirCarrito}><Icono n="carrito" size={18} /> Ver pedido</button>
        <button className="btn btn-primario" style={{ flex: 1 }} onClick={() => { cerrar(); ir('/carrito'); }}>Ir a pagar · {dinero(carrito.total)}</button>
      </>}>
      <div className="agregado-producto">
        <Miniatura src={p.imageUrl} cat={p.category} nombre={p.title} desc={p.description} />
        <div style={{ flex: 1, minWidth: 0 }}><strong>{p.title}</strong><div className="muted chico">{n} × {dinero(p.price)}</div></div>
        <strong>{dinero(p.price * n)}</strong>
      </div>
      <div className="agregado-total"><span>Tu pedido lleva {carrito.unidades} {carrito.unidades === 1 ? 'producto' : 'productos'}</span><strong>{dinero(carrito.total)}</strong></div>
      {sugeridos.length > 0 && (
        <>
          <h3 className="detalle-sub" style={{ marginTop: 18 }}>¿Le sumas algo?</h3>
          <div className="pila" style={{ gap: 8 }}>{sugeridos.map((x) => <MiniTarjeta key={x.id} p={x} />)}</div>
        </>
      )}
      <button className="btn btn-texto" style={{ marginTop: 10, width: '100%' }} onClick={cerrar}>Seguir pidiendo</button>
    </Hoja>
  );
}

/** Carrito que se desliza desde la derecha (en el celular sube desde abajo). */
export function CarritoLateral({ cerrar }: { cerrar: () => void }) {
  const carrito = useCarrito();
  const { tienda } = useTienda();
  const ir = useNavigate();
  const [saliendo, setSaliendo] = useState(false);
  const salir = (luego?: () => void) => { setSaliendo(true); setTimeout(() => { cerrar(); luego?.(); }, 220); };
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') salir(); };
    document.addEventListener('keydown', f);
    const antes = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', f); document.body.style.overflow = antes; };
  });
  const sugeridos = tienda ? complementos(tienda, new Set(carrito.lineas.map((l) => l.producto.id)), 4) : [];

  return createPortal(
    <div className={`cajon-fondo ${saliendo ? 'sale' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) salir(); }}>
      <aside className="cajon" role="dialog" aria-modal aria-label="Tu pedido">
        <div className="cajon-cabeza">
          <span className="hoja-ico tono-ico-marca"><Icono n="carrito" size={20} /></span>
          <div style={{ flex: 1 }}><h2>Tu pedido</h2><span className="muted chico">{carrito.unidades} {carrito.unidades === 1 ? 'producto' : 'productos'}</span></div>
          <button className="btn-icono" onClick={() => salir()} aria-label="Cerrar"><Icono n="cerrar" /></button>
        </div>
        <div className="cajon-cuerpo">
          {carrito.lineas.length === 0 ? (
            <div className="cajon-vacio">
              <div className="plato tono-2" style={{ width: 120, height: 120, borderRadius: 30 }}><Icono n="carrito" size={44} /></div>
              <strong>Tu pedido está vacío</strong>
              <span className="muted">Mira el menú y agrega lo que se te antoje.</span>
              <button className="btn btn-primario" onClick={() => salir(() => ir('/productos'))}>Ver el menú</button>
            </div>
          ) : carrito.lineas.map(({ producto: p, cantidad }, i) => (
            <div key={p.id} className="cajon-linea" style={{ '--i': i } as CSSProperties}>
              <Miniatura src={p.imageUrl} cat={p.category} nombre={p.title} desc={p.description} />
              <div className="info"><strong>{p.title}</strong><span className="muted chico">{dinero(p.price)} c/u</span>
                <Contador valor={cantidad} cambiar={(v) => carrito.poner(p, v)} />
              </div>
              <div className="cajon-precio">
                <strong>{dinero(p.price * cantidad)}</strong>
                <button className="btn-icono" onClick={() => { carrito.poner(p, 0); avisar(`Quitamos ${p.title}`, 'info'); }} aria-label={`Quitar ${p.title}`}><Icono n="basura" size={17} /></button>
              </div>
            </div>
          ))}
          {carrito.lineas.length > 0 && sugeridos.length > 0 && (
            <>
              <h3 className="detalle-sub" style={{ marginTop: 18 }}>Para acompañar</h3>
              <div className="pila" style={{ gap: 8 }}>{sugeridos.map((x) => <MiniTarjeta key={x.id} p={x} />)}</div>
            </>
          )}
        </div>
        {carrito.lineas.length > 0 && (
          <div className="cajon-pie">
            <div className="linea"><span className="muted">Subtotal</span><strong className="total">{dinero(carrito.total)}</strong></div>
            <span className="muted chico">El domicilio y la forma de pago los eliges en el siguiente paso.</span>
            <button className="btn btn-primario btn-grande btn-ancho" onClick={() => salir(() => ir('/carrito'))}>Ir a pagar <Icono n="flecha" size={18} /></button>
            <button className="btn btn-texto btn-ancho" onClick={() => salir()}>Seguir pidiendo</button>
          </div>
        )}
      </aside>
    </div>,
    document.body,
  );
}

const PASOS_CREANDO: { icono: NombreIcono; texto: string }[] = [
  { icono: 'nota', texto: 'Revisando tu pedido' },
  { icono: 'fuego', texto: 'Enviándolo a la cocina' },
  { icono: 'check', texto: 'Confirmando con el restaurante' },
];

/** Pantalla completa mientras se crea el pedido: pasos que se van marcando y, al final, la confirmación. */
export function CreandoPedido({ listo, numero }: { listo: boolean; numero?: number }) {
  const [paso, setPaso] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setPaso((x) => Math.min(x + 1, PASOS_CREANDO.length - 1)), 750);
    return () => clearInterval(t);
  }, []);
  const hecho = (i: number) => listo || i < paso;
  return createPortal(
    <div className={`creando ${listo ? 'listo' : ''}`} role="status" aria-live="polite">
      <div className="creando-tarjeta">
        <div className="creando-arte">
          <span className="anillo" /><span className="anillo dos" />
          <span className="creando-ico">{listo ? <Icono n="check" size={44} /> : <Icono n="cubiertos" size={40} />}</span>
        </div>
        <h2>{listo ? `¡Pedido${numero ? ` #${numero}` : ''} creado!` : 'Creando tu pedido…'}</h2>
        <p className="muted">{listo ? 'Ya lo tiene la cocina. Te llevamos al seguimiento.' : 'No cierres esta ventana, tarda solo un momento.'}</p>
        <ol className="creando-pasos">
          {PASOS_CREANDO.map((x, i) => (
            <li key={x.texto} className={hecho(i) ? 'hecho' : i === paso ? 'activo' : ''}>
              <span className="marca-paso">{hecho(i) ? <Icono n="check" size={14} /> : <Icono n={x.icono} size={14} />}</span>{x.texto}
            </li>
          ))}
        </ol>
      </div>
    </div>,
    document.body,
  );
}
