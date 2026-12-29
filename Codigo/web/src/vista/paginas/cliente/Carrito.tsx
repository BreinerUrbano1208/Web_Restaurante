import { lazy, Suspense, useEffect, useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { mensajeDe } from '../../../modelo/api/client';
import { pedidos, publico } from '../../../modelo/api/endpoints';
import type { MetodoPago, Producto, TipoPedido } from '../../../modelo/api/types';
import { avisar, useConfirmar } from '../../componentes/comunes/Avisos';
import Icono, { type NombreIcono } from '../../componentes/comunes/Icono';
import { CreandoPedido, MiniTarjeta } from '../../componentes/tienda/Tienda';
import {
  Aviso,
  Campo,
  Contador,
  Hoja,
  Miniatura,
  Opcion,
  Vacio,
} from '../../componentes/comunes/ui';
import { dinero, METODOS, PAGO, TIPO } from '../../../modelo/reglas/format';
import { useDatos } from '../../../controlador/hooks/hooks';
import Frases from '../../componentes/pedidos/Frases';
import { claveLinea, precioLinea, useCarrito } from '../../../controlador/estado/carrito';
import { useNegocio } from '../../../controlador/estado/negocio';
import { useSesion } from '../../../controlador/estado/sesion';
import { useTienda } from '../../../controlador/estado/tienda';
import { complementos } from '../../../modelo/reglas/tienda';
import { empujarHistorial, EVENTO_HISTORIAL } from '../../../controlador/navegador/atras';

const ENTREGA: { t: TipoPedido; icono: NombreIcono; titulo: string; desc: string; tono: number }[] =
  [
    {
      t: 'recoger',
      icono: 'bolsa',
      titulo: 'Para recoger',
      desc: 'Pasas por él al local',
      tono: 3,
    },
    { t: 'domicilio', icono: 'moto', titulo: 'A domicilio', desc: 'Te lo llevamos', tono: 5 },
    {
      t: 'mesa',
      icono: 'mesa',
      titulo: 'Estoy en el local',
      desc: 'Te lo servimos en la mesa',
      tono: 4,
    },
  ];

const ICONO_PAGO: Record<MetodoPago, NombreIcono> = {
  EFECTIVO: 'billete',
  TARJETA: 'tarjeta',
  NEQUI: 'celular',
  DAVIPLATA: 'celular',
  BREB: 'celular',
};

const PASOS = ['Tu pedido', 'Entrega', 'Pago'];
// El mapa solo se descarga si el cliente lo abre.
const MapaUbicacion = lazy(() => import('../../componentes/comunes/MapaUbicacion'));

export default function Carrito() {
  const carrito = useCarrito();
  const { sesion } = useSesion();
  const { negocio } = useNegocio();
  const confirmar = useConfirmar();
  const ir = useNavigate();
  const u = sesion?.user;

  const [paso, setPaso] = useState(0);
  const [atras, setAtras] = useState(false);
  const [tipo, setTipo] = useState<TipoPedido>('recoger');
  const [mesa, setMesa] = useState<number | null>(null);
  const [nombre, setNombre] = useState(u?.name ?? '');
  const [celular, setCelular] = useState(u?.phone ?? '');
  const [direccion, setDireccion] = useState(u?.address ?? '');
  const [barrio, setBarrio] = useState(u?.neighborhood ?? '');
  const [ubicacion, setUbicacion] = useState<{ lat: number; lng: number } | null>(null);
  const [verMapa, setVerMapa] = useState(false);
  const [pago, setPago] = useState<MetodoPago>('EFECTIVO');
  const [nota, setNota] = useState('');
  const [creando, setCreando] = useState<{ listo: boolean; numero?: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Sugerencias ("¿Le sumas algo?"): salen una sola vez, al tocar Ordenar.
  const { tienda, editar } = useTienda();
  const [sugeridos, setSugeridos] = useState<Producto[] | null>(null);
  const [yaSugerido, setYaSugerido] = useState(false);

  const mesas = useDatos(publico.mesas, tipo === 'mesa' && paso === 1 ? 15_000 : 0, [tipo, paso]);
  const medios = negocio?.paymentMethods?.length ? negocio.paymentMethods : METODOS;

  useEffect(() => {
    if (!medios.includes(pago)) setPago(medios[0]);
  }, [medios, pago]);

  const esPersonal = !!sesion && sesion.role !== 'cliente';
  const cerrado = !!negocio && !negocio.online;
  // Lo que el administrador dejó activo en Configuración → Tipos de pedido.
  const tipos = negocio?.orderTypes ?? { recoger: true, domicilio: true };
  const entregas = ENTREGA.filter((e) => e.t === 'mesa' || tipos[e.t] !== false);

  useEffect(() => {
    if (!entregas.some((e) => e.t === tipo)) setTipo(entregas[0].t);
  }, [entregas, tipo]);

  const minimo = negocio?.delivery?.minimum ?? 0;
  const faltaMinimo = tipo === 'domicilio' && minimo > 0 && carrito.total < minimo;

  // Qué falta en el paso de entrega (para guiar sin formularios rojos).
  const falta = (() => {
    if (nombre.trim().length < 2) return 'Escribe tu nombre';
    if (celular.replace(/\D/g, '').length < 7) return 'Escribe tu celular';
    if (tipo === 'domicilio' && direccion.trim().length < 5) return 'Escribe la dirección';
    if (tipo === 'domicilio' && barrio.trim().length < 2) return 'Escribe el barrio';
    if (tipo === 'mesa' && !mesa) return 'Elige tu mesa';
    if (faltaMinimo) return `El domicilio es desde ${dinero(minimo)}`;
    return null;
  })();

  // Cada paso queda en el historial: el botón atrás del celular vuelve al paso anterior en vez de salir del carrito.
  const pasoDe = () => (history.state as { pasoCarrito?: number } | null)?.pasoCarrito ?? 0;
  const pasoActual = useRef(paso);
  pasoActual.current = paso;

  useEffect(() => {
    const alVolver = () => {
      const p = Math.min(pasoDe(), 2);
      if (p === pasoActual.current) return;
      setAtras(p < pasoActual.current);
      setError(null);
      setPaso(p);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    window.addEventListener(EVENTO_HISTORIAL, alVolver);
    return () => window.removeEventListener(EVENTO_HISTORIAL, alVolver);
  }, []);

  const irA = (n: number) => {
    if (n === paso) return;

    // Hacia atrás: si los pasos están en el historial, se retrocede en él (así no quedan pasos "repetidos").
    if (n < paso && pasoDe() === paso && paso - n <= history.length - 1) {
      history.go(n - paso);
      return;
    }

    if (n > paso) empujarHistorial({ pasoCarrito: n });
    setAtras(n < paso);
    setError(null);
    setPaso(n);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const siguiente = () => {
    if (paso === 0 && !sesion) {
      ir('/entrar', { state: { desde: '/carrito' } });
      return;
    }

    if (paso === 0 && !yaSugerido && tienda) {
      const lista = complementos(tienda, new Set(carrito.lineas.map((l) => l.producto.id)), 4);
      setYaSugerido(true);

      if (lista.length) {
        setSugeridos(lista);
        return;
      }
    }

    if (paso === 1 && falta) {
      setError(falta);
      return;
    }

    irA(paso + 1);
  };

  const enviar = async () => {
    setError(null);
    setOcupado(true);
    setCreando({ listo: false });
    const inicio = Date.now();
    const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

    try {
      const r = await pedidos.crear({
        customerName: nombre.trim(),
        phone: celular.trim(),
        type: tipo,
        paymentMethod: pago,
        note: nota.trim(),
        ...(tipo === 'mesa' ? { tableNumber: mesa! } : {}),
        ...(tipo === 'domicilio'
          ? { address: direccion.trim(), neighborhood: barrio.trim(), location: ubicacion }
          : {}),
        items: carrito.lineas.map((l) => ({
          productId: l.producto.id,
          quantity: l.cantidad,
          ...(l.extra
            ? {
                remove: l.extra.remove,
                choices: l.extra.choices.map((c) => ({ group: c.group, option: c.option })),
                ...(l.extra.note ? { note: l.extra.note } : {}),
              }
            : {}),
        })),
      });
      await esperar(Math.max(0, 2300 - (Date.now() - inicio)));
      setCreando({ listo: true, numero: r.id });
      await esperar(1300);
      carrito.vaciar();
      ir('/mis-pedidos', { state: { nuevo: r.id } });
    } catch (err) {
      setCreando(null);
      setError(mensajeDe(err));
    } finally {
      setOcupado(false);
    }
  };

  const vaciar = async () => {
    if (
      await confirmar({
        titulo: '¿Vaciar el carrito?',
        texto: 'Se quitarán todos los productos.',
        boton: 'Vaciar',
        peligro: true,
        icono: 'basura',
      })
    ) {
      carrito.vaciar();
      avisar('Carrito vacío', 'info');
    }
  };

  if (!carrito.lineas.length) {
    return (
      <div style={{ maxWidth: 520, margin: '40px auto' }}>
        <Vacio icono="carrito" pato>
          <h2 style={{ color: 'var(--tinta)' }}>Tu carrito está vacío</h2>
          <p>Mira el menú y agrega lo que se te antoje.</p>
          <Link to="/productos" className="btn btn-primario">
            Ver el menú
          </Link>
        </Vacio>
      </div>
    );
  }

  const entrega = ENTREGA.find((e) => e.t === tipo)!;

  return (
    <>
      {creando && <CreandoPedido listo={creando.listo} numero={creando.numero} />}
      <h1 style={{ marginBottom: 18 }}>Tu pedido</h1>
      <div className="pasos-cabeza" role="list">
        {PASOS.map((t, i) => (
          <button
            key={t}
            role="listitem"
            className={`paso-chip ${i < paso ? 'hecho' : i === paso ? 'ahora' : ''}`}
            disabled={i >= paso}
            onClick={() => irA(i)}
            aria-current={i === paso ? 'step' : undefined}
          >
            <b>{i < paso ? <Icono n="check" size={15} /> : i + 1}</b>
            <span>{t}</span>
          </button>
        ))}
      </div>

      {sugeridos && (
        <Hoja
          titulo="¿Le sumas algo?"
          sub="Antes de ordenar, esto combina con tu pedido"
          icono="mas"
          tono="coral"
          chica
          cerrar={() => setSugeridos(null)}
          pie={
            <>
              <button className="btn btn-borde" onClick={() => setSugeridos(null)}>
                Volver
              </button>
              <button
                className="btn btn-primario"
                style={{ flex: 1 }}
                onClick={() => {
                  setSugeridos(null);
                  irA(1);
                }}
              >
                Continuar · {dinero(carrito.total)} <Icono n="flecha" size={18} />
              </button>
            </>
          }
        >
          <div className="pila" style={{ gap: 8 }}>
            {sugeridos.map((x) => (
              <MiniTarjeta key={x.id} p={x} />
            ))}
          </div>
          <button
            className="btn btn-texto"
            style={{ marginTop: 10, width: '100%' }}
            onClick={() => {
              setSugeridos(null);
              irA(1);
            }}
          >
            No, gracias
          </button>
        </Hoja>
      )}

      <div className="checkout">
        <section key={paso} className={`paso-panel ${atras ? 'atras' : ''}`}>
          {paso === 0 && (
            <>
              <h2>Revisa tu pedido</h2>
              <p className="muted">Cambia cantidades o agrega una indicación para la cocina.</p>
              {carrito.lineas.map((l) => {
                const { producto: p, cantidad } = l;
                const clave = claveLinea(l);

                return (
                  <div key={clave} className="linea-carrito">
                    <Miniatura
                      src={p.imageUrl}
                      cat={p.category}
                      nombre={p.title}
                      desc={p.description}
                    />
                    <div className="info">
                      <strong>{p.title}</strong>
                      <span className="muted">{dinero(precioLinea(l))} c/u</span>
                      <Frases c={l.extra} />
                      <button
                        className="btn-editar"
                        onClick={() => editar(l)}
                        aria-label={`Editar ${p.title}`}
                      >
                        <Icono n="editar" size={15} /> Editar
                      </button>
                    </div>
                    <Contador
                      valor={cantidad}
                      cambiar={(v) => {
                        carrito.cambiarLinea(clave, v);
                        if (!v) avisar(`Quitamos ${p.title}`, 'info');
                      }}
                    />
                    <strong style={{ minWidth: 84, textAlign: 'right' }}>
                      {dinero(precioLinea(l) * cantidad)}
                    </strong>
                  </div>
                );
              })}
              <Campo label="¿Alguna indicación? (opcional)">
                <textarea
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  maxLength={300}
                  placeholder="Sin cebolla, salsas aparte, bien tostado…"
                />
              </Campo>
              <div className="paso-acciones">
                <button className="btn btn-texto" onClick={vaciar}>
                  <Icono n="basura" size={17} /> Vaciar
                </button>
                <Link to="/productos" className="btn btn-borde">
                  Agregar más
                </Link>
                <button className="btn btn-primario btn-grande" onClick={siguiente}>
                  {sesion ? 'Ordenar' : 'Entra para ordenar'} <Icono n="flecha" size={18} />
                </button>
              </div>
            </>
          )}

          {paso === 1 && (
            <>
              <h2>¿Cómo lo quieres?</h2>
              <p className="muted">Elige y completa tus datos.</p>
              <div className="opciones" style={{ marginBottom: 20 }}>
                {entregas.map((e) => (
                  <Opcion
                    key={e.t}
                    icono={e.icono}
                    titulo={e.titulo}
                    desc={e.desc}
                    tono={e.tono}
                    sel={tipo === e.t}
                    onClick={() => {
                      setTipo(e.t);
                      setError(null);
                    }}
                  />
                ))}
              </div>

              {(!tipos.recoger || !tipos.domicilio) && (
                <p className="muted chico" style={{ marginTop: -10, marginBottom: 16 }}>
                  {!tipos.domicilio && !tipos.recoger
                    ? 'Hoy solo recibimos pedidos en el local.'
                    : !tipos.domicilio
                      ? 'Hoy no hay domicilios.'
                      : 'Hoy no hay pedidos para recoger.'}
                </p>
              )}
              {faltaMinimo && (
                <div style={{ marginBottom: 16 }}>
                  <Aviso tipo="info">
                    El pedido mínimo para domicilio es {dinero(minimo)}. Te faltan{' '}
                    {dinero(minimo - carrito.total)}.
                  </Aviso>
                </div>
              )}
              {tipo === 'recoger' && negocio?.address && (
                <p className="muted chico" style={{ marginTop: -10, marginBottom: 16 }}>
                  Recoges en {negocio.address}.
                </p>
              )}
              <div className="form">
                {tipo === 'mesa' && (
                  <>
                    <div className="ayuda-mesa" role="note">
                      <span className="ayuda-mesa-dibujo" aria-hidden>
                        <svg viewBox="0 0 64 48" width="64" height="48">
                          <rect
                            x="4"
                            y="22"
                            width="56"
                            height="8"
                            rx="4"
                            fill="currentColor"
                            opacity=".35"
                          />
                          <rect
                            x="12"
                            y="30"
                            width="5"
                            height="16"
                            rx="2"
                            fill="currentColor"
                            opacity=".35"
                          />
                          <rect
                            x="47"
                            y="30"
                            width="5"
                            height="16"
                            rx="2"
                            fill="currentColor"
                            opacity=".35"
                          />
                          <rect x="22" y="4" width="20" height="18" rx="4" fill="currentColor" />
                          <text
                            x="32"
                            y="17"
                            textAnchor="middle"
                            fontSize="11"
                            fontWeight="800"
                            fill="var(--superficie)"
                          >
                            7
                          </text>
                        </svg>
                      </span>
                      <div>
                        <strong>¿Cuál es mi mesa?</strong>
                        <p>
                          El número está en el <b>letrero o sticker sobre tu mesa</b>. Si no lo ves,
                          pregúntale a un mesero: con gusto te ayuda.
                        </p>
                      </div>
                    </div>
                    <Campo label="Toca tu mesa">
                      {mesas.cargando && !mesas.datos ? (
                        <span className="muted">Buscando mesas…</span>
                      ) : (
                        <div className="mesas">
                          {(mesas.datos ?? []).map((m) => {
                            const ocupada = m.occupied && !m.mine;

                            return (
                              <button
                                type="button"
                                key={m.id}
                                className={`mesa ${mesa === m.number ? 'sel' : ''} ${ocupada ? 'ocupada' : ''}`}
                                onClick={() => {
                                  setMesa(m.number);
                                  setError(null);
                                }}
                              >
                                <strong>{m.number}</strong>
                                <span className="chico">
                                  {m.mine
                                    ? 'Tu mesa'
                                    : ocupada
                                      ? 'Ocupada'
                                      : (m.zone ?? `${m.capacity} pers.`)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </Campo>
                  </>
                )}
                <div className="fila">
                  <Campo label="Tu nombre">
                    <input
                      value={nombre}
                      onChange={(e) => setNombre(e.target.value)}
                      maxLength={60}
                      autoComplete="given-name"
                    />
                  </Campo>
                  <Campo label="Celular">
                    <input
                      value={celular}
                      onChange={(e) => setCelular(e.target.value)}
                      inputMode="tel"
                      placeholder="300 123 4567"
                      autoComplete="tel"
                    />
                  </Campo>
                </div>
                {tipo === 'domicilio' && (
                  <div className="fila">
                    <Campo label="Dirección">
                      <input
                        value={direccion}
                        onChange={(e) => setDireccion(e.target.value)}
                        maxLength={120}
                        placeholder="Cra 10 # 20-30, apto 401"
                        autoComplete="street-address"
                      />
                    </Campo>
                    <Campo label="Barrio o conjunto">
                      <input
                        value={barrio}
                        onChange={(e) => setBarrio(e.target.value)}
                        maxLength={80}
                      />
                    </Campo>
                  </div>
                )}
                {tipo === 'domicilio' && (
                  <div className={`ubicacion-mapa ${ubicacion ? 'marcada' : ''}`}>
                    <span className="um-ico">
                      <Icono n="pin" size={20} />
                    </span>
                    <div className="um-texto">
                      <strong>
                        {ubicacion ? 'Ubicación marcada en el mapa' : 'Marca tu casa en el mapa'}
                      </strong>
                      <span className="muted chico">
                        {ubicacion
                          ? 'El repartidor la verá en su celular.'
                          : 'Opcional, pero así el repartidor llega más rápido.'}
                      </span>
                    </div>
                    <div className="um-acciones">
                      {ubicacion && (
                        <button
                          type="button"
                          className="btn btn-texto btn-chico"
                          onClick={() => setUbicacion(null)}
                        >
                          Quitar
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-borde btn-chico"
                        onClick={() => setVerMapa(true)}
                      >
                        <Icono n="pin" size={15} /> {ubicacion ? 'Cambiar' : 'Abrir mapa'}
                      </button>
                    </div>
                  </div>
                )}
                {verMapa && (
                  <Suspense
                    fallback={
                      <div className="hoja-fondo">
                        <div className="spinner" style={{ margin: 'auto' }} />
                      </div>
                    }
                  >
                    <MapaUbicacion
                      inicial={ubicacion}
                      ciudad={negocio?.city}
                      cerrar={() => setVerMapa(false)}
                      listo={(p, lugar) => {
                        setUbicacion(p);
                        setVerMapa(false);

                        if (lugar?.direccion && direccion.trim().length < 5)
                          setDireccion(lugar.direccion);

                        if (lugar?.barrio && barrio.trim().length < 2) setBarrio(lugar.barrio);
                        avisar('Ubicación guardada');
                      }}
                    />
                  </Suspense>
                )}
              </div>
              {error && (
                <div style={{ marginTop: 16 }}>
                  <Aviso>{error}</Aviso>
                </div>
              )}
              <div className="paso-acciones">
                <button className="btn btn-borde" onClick={() => irA(0)}>
                  <Icono n="atras" size={18} /> Atrás
                </button>
                <button className="btn btn-primario btn-grande" onClick={siguiente}>
                  Continuar <Icono n="flecha" size={18} />
                </button>
              </div>
            </>
          )}

          {paso === 2 && (
            <>
              <h2>¿Cómo vas a pagar?</h2>
              <p className="muted">
                {tipo === 'domicilio'
                  ? 'Pagas cuando te llegue el pedido.'
                  : tipo === 'mesa'
                    ? 'Pagas al final, en la mesa.'
                    : 'Pagas al recoger.'}
              </p>
              <div className="opciones">
                {medios.map((m) => (
                  <Opcion
                    key={m}
                    icono={ICONO_PAGO[m]}
                    titulo={PAGO[m]}
                    sel={pago === m}
                    onClick={() => setPago(m)}
                  />
                ))}
              </div>
              {cerrado && (
                <div style={{ marginTop: 16 }}>
                  <Aviso tipo="info">
                    Estamos cerrados: podrás enviar el pedido cuando abramos.
                    {negocio?.hours ? ` Horario: ${negocio.hours.replace(/\.$/, '')}.` : ''}
                  </Aviso>
                </div>
              )}
              {esPersonal && (
                <div style={{ marginTop: 16 }}>
                  <Aviso tipo="info">
                    Estás con una cuenta del personal. Para pedir, entra con una cuenta de cliente.
                  </Aviso>
                </div>
              )}
              {error && (
                <div style={{ marginTop: 16 }}>
                  <Aviso>{error}</Aviso>
                </div>
              )}
              <div className="paso-acciones">
                <button className="btn btn-borde" onClick={() => irA(1)}>
                  <Icono n="atras" size={18} /> Atrás
                </button>
                <button
                  className="btn btn-primario btn-grande"
                  disabled={ocupado || esPersonal}
                  onClick={enviar}
                >
                  {ocupado ? (
                    <>
                      <span className="spinner" style={{ borderTopColor: 'currentColor' }} />{' '}
                      Enviando…
                    </>
                  ) : (
                    <>Ordenar ahora · {dinero(carrito.total)}</>
                  )}
                </button>
              </div>
            </>
          )}
        </section>

        <aside className="resumen-pedido" aria-label="Resumen">
          <div className="mi-pedido-cabeza">
            <h2>Resumen</h2>
            <span className="muted chico">
              {carrito.unidades} {carrito.unidades === 1 ? 'producto' : 'productos'}
            </span>
          </div>
          <div className="mantel">
            {carrito.lineas.map((l) => (
              <div key={claveLinea(l)} className="plato-en-mesa">
                <Miniatura
                  src={l.producto.imageUrl}
                  cat={l.producto.category}
                  nombre={l.producto.title}
                  desc={l.producto.description}
                />
                <div>
                  {l.producto.title}
                  <small>
                    {l.cantidad} × {dinero(precioLinea(l))}
                  </small>
                  <Frases c={l.extra} />
                </div>
                <b>{dinero(precioLinea(l) * l.cantidad)}</b>
              </div>
            ))}
          </div>
          <div className="resumen-filas">
            {paso >= 1 && (
              <div className="resumen-dato">
                <Icono n={entrega.icono} size={18} />
                {tipo === 'mesa' && mesa ? `Mesa ${mesa}` : TIPO[tipo]}
                {tipo === 'domicilio' && direccion ? ` · ${direccion}` : ''}
                {tipo === 'domicilio' && ubicacion ? ' · en el mapa' : ''}
              </div>
            )}
            {paso >= 2 && (
              <div className="resumen-dato">
                <Icono n={ICONO_PAGO[pago]} size={18} />
                Pago en {PAGO[pago]}
              </div>
            )}
            {nota && (
              <div className="resumen-dato">
                <Icono n="nota" size={18} />
                {nota}
              </div>
            )}
            <div className="linea" style={{ marginTop: 6 }}>
              <span className="muted">Total</span>
              <span className="total">{dinero(carrito.total)}</span>
            </div>
            {tipo === 'domicilio' && paso >= 1 && (
              <p className="muted chico">
                {negocio?.delivery?.minutes
                  ? `Llega en unos ${negocio.delivery.minutes} minutos. `
                  : ''}
                El valor del domicilio te lo confirma el restaurante.
              </p>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
