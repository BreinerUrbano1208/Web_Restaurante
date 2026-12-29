import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import type { Eleccion, GrupoOpciones, Producto } from '../../../modelo/api/types';
import { categoria } from '../../../modelo/reglas/categoria';
import { dinero, numPedido } from '../../../modelo/reglas/format';
import {
  complementos,
  ETIQUETAS,
  ingredientes,
  sinTildes,
  type Etiqueta,
} from '../../../modelo/reglas/tienda';
import {
  exigeEleccion,
  extraDe,
  faltaElegir,
  gruposDe,
  MAX_NOTA,
  ordenar,
  quitablesDe,
  reglaDe,
  vacia,
} from '../../../modelo/reglas/personalizar';
import {
  claveLinea,
  precioLinea,
  useCarrito,
  type Linea,
} from '../../../controlador/estado/carrito';
import Frases from '../pedidos/Frases';
import { useTienda } from '../../../controlador/estado/tienda';
import { avisar } from '../comunes/Avisos';
import Icono, { type NombreIcono } from '../comunes/Icono';
import { Contador, Hoja, Imagen, Miniatura } from '../comunes/ui';
import { bloquearScroll } from '../../../controlador/navegador/bloqueoScroll';
import { despuesDeCerrar, useCerrarConAtras } from '../../../controlador/navegador/atras';

const ICONO_ETIQUETA: Record<Etiqueta, NombreIcono> = {
  nuevo: 'estrella',
  cargado: 'fuego',
  compartir: 'personas',
};

export function Etiquetas({ p, max = 1 }: { p: Producto; max?: number }) {
  const { tienda } = useTienda();
  const ets = tienda?.etiquetas(p).slice(0, max) ?? [];
  if (!ets.length) return null;

  return (
    <div className="etiquetas">
      {ets.map((e) => (
        <span key={e} className={`sello sello-${e}`}>
          <Icono n={ICONO_ETIQUETA[e]} size={12} />
          {ETIQUETAS[e]}
        </span>
      ))}
    </div>
  );
}

/** Tarjeta de producto estilo tienda: foto, sellos, nombre, precio y botón de agregar. */
export function Tarjeta({ p, i = 0, fila = false }: { p: Producto; i?: number; fila?: boolean }) {
  const { ver, agregar } = useTienda();
  const carrito = useCarrito();
  const n = carrito.cantidadDe(p.id);
  const simple = carrito.soloSimpleDe(p.id) && !exigeEleccion(p);
  const c = categoria(p.category);

  return (
    <article
      className={`tarjeta-tienda tono-${c.tono} ${fila ? 'en-fila' : ''} ${n ? 'en-pedido' : ''}`}
      style={{ '--i': Math.min(i, 10) } as CSSProperties}
    >
      <button className="tarjeta-foto" onClick={() => ver(p)} aria-label={`Ver ${p.title}`}>
        <Imagen
          src={p.imageUrl}
          alt={p.title}
          cat={p.category}
          nombre={p.title}
          desc={p.description}
        />
        <Etiquetas p={p} />
        {n > 0 && (
          <span className="lleva">
            <Icono n="check" size={12} /> {n} en tu pedido
          </span>
        )}
      </button>
      <div className="tarjeta-info">
        <span className="tarjeta-cat">{p.category}</span>
        <button className="tarjeta-nombre" onClick={() => ver(p)}>
          {p.title}
        </button>
        {fila && p.description && <p className="tarjeta-desc">{p.description}</p>}
        <div className="tarjeta-pie">
          <strong className="precio">{dinero(p.price)}</strong>
          {n > 0 && simple ? (
            <Contador valor={n} cambiar={(v) => carrito.poner(p, v)} />
          ) : n > 0 ? (
            <button className="btn-agregar" onClick={() => ver(p)}>
              <Icono n="mas" size={16} /> Otro
            </button>
          ) : (
            <button className="btn-agregar" onClick={() => agregar(p)}>
              <Icono n="mas" size={16} /> {exigeEleccion(p) ? 'Elegir' : 'Agregar'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

/** Mini tarjeta para sugerencias dentro de ventanas. */
export function MiniTarjeta({ p }: { p: Producto }) {
  const carrito = useCarrito();
  const { agregar } = useTienda();
  const n = carrito.cantidadDe(p.id);
  const simple = carrito.soloSimpleDe(p.id) && !exigeEleccion(p);

  return (
    <div className="mini-tarjeta">
      <Miniatura src={p.imageUrl} cat={p.category} nombre={p.title} desc={p.description} />
      <div className="mini-info">
        <strong>{p.title}</strong>
        <span>{dinero(p.price)}</span>
      </div>
      {n > 0 && simple ? (
        <Contador valor={n} cambiar={(v) => carrito.poner(p, v)} />
      ) : (
        <button
          className="agregar"
          aria-label={`Agregar ${p.title}`}
          onClick={() => {
            agregar(p);
          }}
        >
          <Icono n="mas" size={18} />
        </button>
      )}
    </div>
  );
}

/** Fila horizontal deslizable con flechas (como las vitrinas de las tiendas en línea). */
export function Vitrina({
  titulo,
  sub,
  icono,
  tono = 0,
  productos,
  verTodo,
  children,
}: {
  titulo: string;
  sub?: string;
  icono: NombreIcono;
  tono?: number;
  productos?: Producto[];
  verTodo?: () => void;
  children?: ReactNode;
}) {
  const pista = useRef<HTMLDivElement>(null);
  const [bordes, setBordes] = useState({ ini: true, fin: false });

  const medir = () => {
    const el = pista.current;
    if (!el) return;
    setBordes({ ini: el.scrollLeft < 8, fin: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
  };

  useEffect(() => {
    medir();
  }, [productos]);

  const mover = (dir: number) =>
    pista.current?.scrollBy({ left: dir * pista.current.clientWidth * 0.85, behavior: 'smooth' });

  if (productos && !productos.length) return null;

  return (
    <section className="vitrina">
      <div className="vitrina-cabeza">
        <span className={`vitrina-ico tono-${tono}`}>
          <Icono n={icono} size={20} />
        </span>
        <div>
          <h2>{titulo}</h2>
          {sub && <p className="muted chico">{sub}</p>}
        </div>
        <div className="vitrina-acciones">
          {verTodo && (
            <button className="btn btn-texto btn-chico" onClick={verTodo}>
              Ver todo <Icono n="flecha" size={16} />
            </button>
          )}
          <button
            className="flecha-vitrina"
            onClick={() => mover(-1)}
            disabled={bordes.ini}
            aria-label="Anteriores"
          >
            <Icono n="atras" size={18} />
          </button>
          <button
            className="flecha-vitrina"
            onClick={() => mover(1)}
            disabled={bordes.fin}
            aria-label="Siguientes"
          >
            <Icono n="flecha" size={18} />
          </button>
        </div>
      </div>
      <div className="vitrina-pista" ref={pista} onScroll={medir}>
        {children ?? productos!.map((p, i) => <Tarjeta key={p.id} p={p} i={i} />)}
      </div>
    </section>
  );
}

// ---------- Ventanas ----------

export function DetalleProducto({
  p,
  cerrar,
  editar,
}: {
  p: Producto;
  cerrar: () => void;
  editar?: Linea;
}) {
  const { tienda, agregar, ver } = useTienda();
  const carrito = useCarrito();
  const yaTiene = carrito.cantidadDe(p.id);
  // Al editar, arranca con lo que el cliente ya había elegido.
  const [cant, setCant] = useState(editar?.cantidad ?? 1);
  const [quitar, setQuitar] = useState<string[]>(editar?.extra?.remove ?? []);
  const [elegidos, setElegidos] = useState<Eleccion[]>(editar?.extra?.choices ?? []);
  const [nota, setNota] = useState(editar?.extra?.note ?? '');
  const c = categoria(p.category);
  const ing = ingredientes(p);
  const quitables = quitablesDe(p);
  const grupos = gruposDe(p);
  const eleccion = ordenar(p, { remove: quitar, choices: elegidos, note: nota });
  const falta = faltaElegir(p, eleccion);
  const unidad = p.price + extraDe(eleccion);

  const tocarIngrediente = (x: string) =>
    setQuitar((q) => (q.includes(x) ? q.filter((y) => y !== x) : [...q, x]));

  const tocarOpcion = (g: GrupoOpciones, nombre: string, precio: number) =>
    setElegidos((es) => {
      const delGrupo = es.filter((e) => e.group === g.name);
      const ya = delGrupo.some((e) => e.option === nombre);
      if (ya) return es.filter((e) => !(e.group === g.name && e.option === nombre));
      const nueva = { group: g.name, option: nombre, price: precio };
      if (g.max === 1) return [...es.filter((e) => e.group !== g.name), nueva];

      if (delGrupo.length >= g.max) {
        avisar(`En ${g.name.toLowerCase()} puedes elegir máximo ${g.max}`, 'info');
        return es;
      }

      return [...es, nueva];
    });

  const parecidos = editar
    ? []
    : (tienda?.todos ?? []).filter((x) => x.category === p.category && x.id !== p.id).slice(0, 8);

  const extras =
    !editar && tienda
      ? complementos(tienda, new Set([p.id, ...carrito.lineas.map((l) => l.producto.id)]), 4)
      : [];

  const guardar = () => {
    if (!editar) return;
    carrito.reemplazarLinea(claveLinea(editar), p, cant, vacia(eleccion) ? null : eleccion);
    avisar(`Cambios guardados en ${p.title}`);
    cerrar();
  };

  return (
    <Hoja
      titulo={editar ? `Editar ${p.title}` : p.title}
      sub={editar ? 'Cambia lo que lleva y guarda' : undefined}
      ancha
      cerrar={cerrar}
      pie={
        <>
          <div className="contador grande" style={{ animation: 'none' }}>
            <button
              type="button"
              onClick={() => setCant((n) => Math.max(1, n - 1))}
              aria-label="Quitar uno"
            >
              <Icono n="menos" size={18} />
            </button>
            <span key={cant}>{cant}</span>
            <button
              type="button"
              onClick={() => setCant((n) => Math.min(99, n + 1))}
              aria-label="Agregar uno"
            >
              <Icono n="mas" size={18} />
            </button>
          </div>
          <button
            className="btn btn-primario btn-grande"
            style={{ flex: 1 }}
            disabled={!!falta}
            onClick={() =>
              editar ? guardar() : agregar(p, cant, vacia(eleccion) ? null : eleccion)
            }
          >
            {falta ? (
              <>
                <Icono n="info" size={18} /> {falta}
              </>
            ) : editar ? (
              <>
                <Icono n="check" size={18} /> Guardar · {dinero(unidad * cant)}
              </>
            ) : (
              <>
                <Icono n="carrito" size={18} /> Agregar · {dinero(unidad * cant)}
              </>
            )}
          </button>
        </>
      }
    >
      <div className="detalle-tienda">
        <div className="detalle-foto">
          <Imagen
            src={p.imageUrl}
            alt={p.title}
            cat={p.category}
            nombre={p.title}
            desc={p.description}
            className="detalle-plato"
          />
          <Etiquetas p={p} max={3} />
        </div>
        <div className="detalle-datos">
          <span className={`etiqueta-cat tono-${c.tono}`}>
            <Icono n={c.icono} /> {p.category}
          </span>
          <strong className="detalle-precio">{dinero(p.price)}</strong>
          {yaTiene > 0 && !editar && (
            <span className="resumen-dato">
              <Icono n="check" size={16} /> Ya llevas {yaTiene} en tu pedido
            </span>
          )}
          {quitables.length > 0 ? (
            <>
              <h3 className="detalle-sub">
                Lo que trae <small className="muted">· toca para quitar</small>
              </h3>
              <div className="ingredientes">
                {quitables.map((x, i) => {
                  const fuera = quitar.includes(x);

                  return (
                    <button
                      key={x}
                      type="button"
                      className={`ing-quitable ${fuera ? 'fuera' : ''}`}
                      style={{ '--i': i } as CSSProperties}
                      aria-pressed={fuera}
                      aria-label={fuera ? `Volver a poner ${x}` : `Quitar ${x}`}
                      onClick={() => tocarIngrediente(x)}
                    >
                      <Icono n={fuera ? 'mas' : 'cerrar'} size={12} />{' '}
                      {fuera ? `Sin ${x.toLowerCase()}` : x}
                    </button>
                  );
                })}
              </div>
            </>
          ) : ing.length > 1 ? (
            <>
              <h3 className="detalle-sub">Lo que trae</h3>
              <div className="ingredientes">
                {ing.map((x, i) => (
                  <span key={i} style={{ '--i': i } as CSSProperties}>
                    {x}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <p className="muted" style={{ lineHeight: 1.55 }}>
              {p.description || 'Hecho al momento, como en el parche.'}
            </p>
          )}
        </div>
      </div>
      {grupos.map((g) => {
        const n = elegidos.filter((e) => e.group === g.name).length;
        const listo = n >= g.min && n > 0;

        return (
          <section key={g.name} className="grupo-opc">
            <div className="grupo-cabeza">
              <h3>{g.name}</h3>
              <span
                className={`regla ${g.min > 0 && !listo ? 'pendiente' : ''} ${listo ? 'lista' : ''}`}
              >
                {listo && <Icono n="check" size={13} />} {reglaDe(g)}
              </span>
            </div>
            <div
              className="grupo-lista"
              role={g.max === 1 ? 'radiogroup' : 'group'}
              aria-label={g.name}
            >
              {g.options.map((o) => {
                const sel = elegidos.some((e) => e.group === g.name && e.option === o.name);

                return (
                  <button
                    key={o.name}
                    type="button"
                    role={g.max === 1 ? 'radio' : 'checkbox'}
                    aria-checked={sel}
                    className={`opc ${sel ? 'sel' : ''} ${g.max === 1 ? 'redonda' : ''}`}
                    onClick={() => tocarOpcion(g, o.name, o.price)}
                  >
                    <span className="opc-marca" aria-hidden>
                      {sel && <Icono n="check" size={13} />}
                    </span>
                    <span className="opc-nombre">{o.name}</span>
                    {o.price > 0 && <small>+{dinero(o.price)}</small>}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
      <section className="grupo-opc observaciones">
        <div className="grupo-cabeza">
          <h3>
            <label htmlFor={`obs-${p.id}`}>Observaciones</label>
          </h3>
          <span className="regla">Opcional</span>
        </div>
        <textarea
          id={`obs-${p.id}`}
          value={nota}
          maxLength={MAX_NOTA}
          rows={2}
          onChange={(e) => setNota(e.target.value)}
          placeholder="¿Algo especial? Ej: la carne bien asada, las salsas aparte…"
        />
        {nota.length > MAX_NOTA - 30 && (
          <small className="muted obs-cuenta">{MAX_NOTA - nota.length} letras más</small>
        )}
      </section>
      {extras.length > 0 && (
        <>
          <h3 className="detalle-sub" style={{ marginTop: 22 }}>
            Complétalo con
          </h3>
          <div className="mini-grilla">
            {extras.map((x) => (
              <MiniTarjeta key={x.id} p={x} />
            ))}
          </div>
        </>
      )}
      {parecidos.length > 0 && (
        <>
          <h3 className="detalle-sub" style={{ marginTop: 22 }}>
            También te puede gustar
          </h3>
          <div className="parecidos">
            {parecidos.map((x) => (
              <button key={x.id} className="parecido" onClick={() => ver(x)}>
                <Imagen
                  src={x.imageUrl}
                  alt={x.title}
                  cat={x.category}
                  nombre={x.title}
                  desc={x.description}
                />
                <strong>{x.title}</strong>
                <span>{dinero(x.price)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </Hoja>
  );
}

/** Carrito que se desliza desde la derecha (en el celular sube desde abajo). */
export function CarritoLateral({ cerrar }: { cerrar: () => void }) {
  const carrito = useCarrito();
  const { tienda, editar } = useTienda();
  const ir = useNavigate();
  const [saliendo, setSaliendo] = useState(false);

  // Si después de cerrar hay que ir a otra página, se espera a que el carrito quite su entrada del historial.
  const salir = (luego?: () => void) => {
    setSaliendo(true);

    setTimeout(() => {
      if (luego) soltarAtras();
      cerrar();
      if (luego) despuesDeCerrar(luego);
    }, 220);
  };

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === 'Escape') salir();
    };

    document.addEventListener('keydown', f);
    return () => document.removeEventListener('keydown', f);
  });

  useEffect(() => bloquearScroll(), []);
  const soltarAtras = useCerrarConAtras(() => salir());

  const sugeridos = tienda
    ? complementos(tienda, new Set(carrito.lineas.map((l) => l.producto.id)), 4)
    : [];

  return createPortal(
    <div
      className={`cajon-fondo ${saliendo ? 'sale' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) salir();
      }}
    >
      <aside className="cajon" role="dialog" aria-modal aria-label="Tu pedido">
        <div className="cajon-cabeza">
          <span className="hoja-ico tono-ico-marca">
            <Icono n="carrito" size={20} />
          </span>
          <div style={{ flex: 1 }}>
            <h2>Tu pedido</h2>
            <span className="muted chico">
              {carrito.unidades} {carrito.unidades === 1 ? 'producto' : 'productos'}
            </span>
          </div>
          <button className="btn-icono" onClick={() => salir()} aria-label="Cerrar">
            <Icono n="cerrar" />
          </button>
        </div>
        <div className="cajon-cuerpo">
          {carrito.lineas.length === 0 ? (
            <div className="cajon-vacio">
              <div className="plato tono-2" style={{ width: 120, height: 120, borderRadius: 30 }}>
                <Icono n="carrito" size={44} />
              </div>
              <strong>Tu pedido está vacío</strong>
              <span className="muted">Mira el menú y agrega lo que se te antoje.</span>
              <button className="btn btn-primario" onClick={() => salir(() => ir('/productos'))}>
                Ver el menú
              </button>
            </div>
          ) : (
            carrito.lineas.map((l, i) => {
              const { producto: p, cantidad } = l;
              const clave = claveLinea(l);

              return (
                <div key={clave} className="cajon-linea" style={{ '--i': i } as CSSProperties}>
                  <Miniatura
                    src={p.imageUrl}
                    cat={p.category}
                    nombre={p.title}
                    desc={p.description}
                  />
                  <div className="info">
                    <strong>{p.title}</strong>
                    <span className="muted chico">{dinero(precioLinea(l))} c/u</span>
                    <Frases c={l.extra} />
                    <div className="linea-acciones">
                      <Contador valor={cantidad} cambiar={(v) => carrito.cambiarLinea(clave, v)} />
                      <button
                        className="btn-editar"
                        onClick={() => editar(l)}
                        aria-label={`Editar ${p.title}`}
                      >
                        <Icono n="editar" size={15} /> Editar
                      </button>
                    </div>
                  </div>
                  <div className="cajon-precio">
                    <strong>{dinero(precioLinea(l) * cantidad)}</strong>
                    <button
                      className="btn-icono"
                      onClick={() => {
                        carrito.cambiarLinea(clave, 0);
                        avisar(`Quitamos ${p.title}`, 'info');
                      }}
                      aria-label={`Quitar ${p.title}`}
                    >
                      <Icono n="basura" size={17} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
          {carrito.lineas.length > 0 && sugeridos.length > 0 && (
            <>
              <h3 className="detalle-sub" style={{ marginTop: 18 }}>
                Para acompañar
              </h3>
              <div className="pila" style={{ gap: 8 }}>
                {sugeridos.map((x) => (
                  <MiniTarjeta key={x.id} p={x} />
                ))}
              </div>
            </>
          )}
        </div>
        {carrito.lineas.length > 0 && (
          <div className="cajon-pie">
            <div className="linea">
              <span className="muted">Subtotal</span>
              <strong className="total">{dinero(carrito.total)}</strong>
            </div>
            <span className="muted chico">
              El domicilio y la forma de pago los eliges en el siguiente paso.
            </span>
            <button
              className="btn btn-primario btn-grande btn-ancho"
              onClick={() => salir(() => ir('/carrito'))}
            >
              Ordenar <Icono n="flecha" size={18} />
            </button>
            <button className="btn btn-texto btn-ancho" onClick={() => salir()}>
              Seguir pidiendo
            </button>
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
          <span className="anillo" />
          <span className="anillo dos" />
          <span className="creando-ico">
            {listo ? <Icono n="check" size={44} /> : <Icono n="cubiertos" size={40} />}
          </span>
        </div>
        <h2>
          {listo ? `¡Pedido${numero ? ` ${numPedido(numero)}` : ''} creado!` : 'Creando tu pedido…'}
        </h2>
        <p className="muted">
          {listo
            ? 'Ya lo tiene la cocina. Te llevamos al seguimiento.'
            : 'No cierres esta ventana, tarda solo un momento.'}
        </p>
        <ol className="creando-pasos">
          {PASOS_CREANDO.map((x, i) => (
            <li key={x.texto} className={hecho(i) ? 'hecho' : i === paso ? 'activo' : ''}>
              <span className="marca-paso">
                {hecho(i) ? <Icono n="check" size={14} /> : <Icono n={x.icono} size={14} />}
              </span>
              {x.texto}
            </li>
          ))}
        </ol>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Buscador con sugerencias en vivo: con cada letra muestra los productos que empiezan así
 * (primero), luego los que la contienen, y las categorías que coinciden.
 */
export function BuscadorSugerencias({
  className = '',
  placeholder,
  grande = false,
}: {
  className?: string;
  placeholder: string;
  grande?: boolean;
}) {
  const { tienda, ver } = useTienda();
  const ir = useNavigate();
  const [q, setQ] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(-1);
  const caja = useRef<HTMLFormElement>(null);

  const texto = sinTildes(q.trim());

  const productos =
    !texto || !tienda
      ? []
      : tienda.todos
          .map((p) => {
            const t = sinTildes(p.title);

            const puntos = t.startsWith(texto)
              ? 0
              : t.split(/\s+/).some((w) => w.startsWith(texto))
                ? 1
                : t.includes(texto)
                  ? 2
                  : sinTildes(`${p.description ?? ''} ${p.category}`).includes(texto)
                    ? 3
                    : -1;
            return { p, puntos };
          })
          .filter((x) => x.puntos >= 0)
          .sort((a, b) => a.puntos - b.puntos || a.p.title.localeCompare(b.p.title, 'es'));

  const cats =
    !texto || !tienda
      ? []
      : tienda.categorias.filter((c) => sinTildes(c.nombre).includes(texto)).slice(0, 3);
  const lista = productos.slice(0, 6).map((x) => x.p);
  const mostrar = abierto && texto.length > 0;

  useEffect(() => {
    if (!mostrar) return;

    const fuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false);
    };

    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
  }, [mostrar]);

  const todos = () => {
    setAbierto(false);
    ir(q.trim() ? `/productos?q=${encodeURIComponent(q.trim())}` : '/productos');
  };

  const elegir = (p: Producto) => {
    setAbierto(false);
    setQ('');
    ver(p);
  };

  return (
    <form
      ref={caja}
      className={`buscador buscador-vivo ${grande ? 'buscador-grande' : ''} ${className}`}
      role="search"
      onSubmit={(e) => {
        e.preventDefault();

        if (activo >= 0 && lista[activo]) elegir(lista[activo]);
        else todos();
      }}
    >
      <Icono n="buscar" size={grande ? 20 : 18} />
      <input
        type="search"
        placeholder={placeholder}
        value={q}
        aria-label="Buscar en el menú"
        autoComplete="off"
        role="combobox"
        aria-expanded={mostrar}
        aria-controls="sugerencias-menu"
        aria-autocomplete="list"
        onChange={(e) => {
          setQ(e.target.value);
          setAbierto(true);
          setActivo(-1);
        }}
        onFocus={() => setAbierto(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setAbierto(true);
            setActivo((a) => Math.min(a + 1, lista.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActivo((a) => Math.max(a - 1, -1));
          } else if (e.key === 'Escape') setAbierto(false);
        }}
      />
      {mostrar && (
        <div className="sugerencias" id="sugerencias-menu" role="listbox">
          {cats.length > 0 && (
            <div className="sug-cats">
              {cats.map((c) => (
                <button
                  type="button"
                  key={c.nombre}
                  className={`tono-${categoria(c.nombre).tono}`}
                  onClick={() => {
                    setAbierto(false);
                    ir(`/productos?cat=${encodeURIComponent(c.nombre)}`);
                  }}
                >
                  {c.nombre} <small>{c.n}</small>
                </button>
              ))}
            </div>
          )}
          {lista.length === 0 && cats.length === 0 && (
            <p className="sug-nada">No encontramos “{q.trim()}”. Prueba con otra palabra.</p>
          )}
          {lista.map((p, i) => (
            <button
              type="button"
              role="option"
              aria-selected={i === activo}
              key={p.id}
              className={`sug-item ${i === activo ? 'activo' : ''}`}
              onMouseEnter={() => setActivo(i)}
              onClick={() => elegir(p)}
            >
              <Miniatura src={p.imageUrl} cat={p.category} nombre={p.title} desc={p.description} />
              <span className="sug-texto">
                <Resaltar texto={p.title} buscar={q.trim()} />
                <small>{p.category}</small>
              </span>
              <strong>{dinero(p.price)}</strong>
            </button>
          ))}
          {productos.length > 0 && (
            <button type="button" className="sug-todos" onClick={todos}>
              Ver los {productos.length} resultados de “{q.trim()}” <Icono n="flecha" size={16} />
            </button>
          )}
        </div>
      )}
    </form>
  );
}

/** Pone en negrita la parte del nombre que coincide con lo escrito. */
function Resaltar({ texto, buscar }: { texto: string; buscar: string }) {
  const i = sinTildes(texto).indexOf(sinTildes(buscar));
  if (!buscar || i < 0) return <span>{texto}</span>;

  return (
    <span>
      {texto.slice(0, i)}
      <mark>{texto.slice(i, i + buscar.length)}</mark>
      {texto.slice(i + buscar.length)}
    </span>
  );
}
