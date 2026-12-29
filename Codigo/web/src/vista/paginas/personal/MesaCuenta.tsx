import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { pedidos, salon } from '../../../modelo/api/endpoints';
import type {
  CuentaMesa,
  Eleccion,
  MetodoPago,
  Personalizacion,
  Producto,
} from '../../../modelo/api/types';
import Adiciones, { FlechaAdiciones } from '../../componentes/pedidos/Adiciones';
import { avisar, useConfirmar } from '../../componentes/comunes/Avisos';
import CajaProductos from '../../componentes/pedidos/CajaProductos';
import CambiarMesa from '../../componentes/mesas/CambiarMesa';
import Deslizar from '../../componentes/comunes/Deslizar';
import EliminarProducto, { admiteEliminar } from '../../componentes/pedidos/EliminarProducto';
import Frases from '../../componentes/pedidos/Frases';
import Icono, { type NombreIcono } from '../../componentes/comunes/Icono';
import Observaciones, { admiteObservaciones } from '../../componentes/pedidos/Observaciones';
import MenuMas from '../../componentes/comunes/MenuMas';
import TomarPedido from '../../componentes/pedidos/TomarPedido';
import { Aviso, CampoDinero, Contador, Hoja, Vacio } from '../../componentes/comunes/ui';
import { dinero, ESTADO, hora, METODOS, numPedido, PAGO } from '../../../modelo/reglas/format';
import { useAccion, useDatos } from '../../../controlador/hooks/hooks';
import { useBorradorMesa } from '../../../controlador/hooks/borradorMesa';
import { juntarItems, type ItemJunto } from '../../../modelo/reglas/juntarItems';
import {
  adicionesDe,
  claveDe,
  extraDe,
  MAX_NOTA,
  repartirAdiciones,
  vacia as sinCambios,
} from '../../../modelo/reglas/personalizar';
import { esAdicion } from '../../../modelo/reglas/tienda';
import { useNegocio } from '../../../controlador/estado/negocio';
import { useSesion } from '../../../controlador/estado/sesion';

interface Linea {
  p: Producto;
  n: number;
  extra: Personalizacion | null;
}

// Cuenta de una mesa, como la caja de un restaurante:
// en PC, los productos a la izquierda y la cuenta con el cobro a la derecha;
// en el celular, la cuenta y el cobro uno debajo del otro (los productos se agregan en una ventana).
export default function MesaCuenta() {
  const n = Number(useParams().numero);
  const { datos: cuenta, error, cargando, recargar } = useDatos(() => salon.cuenta(n), 8000, [n]);
  const [agregar, setAgregar] = useState(false);
  // Lo que se va armando para la mesa queda guardado aunque se cambie de apartado.
  const [lineas, setLineas] = useBorradorMesa<Linea>(n);
  const [notaAbierta, setNotaAbierta] = useState<number | null>(null);
  // Producto por enviar al que se le están poniendo adiciones.
  const [adicionar, setAdicionar] = useState<number | null>(null);
  // …o el que ya está en la cuenta.
  const [adicionarEnviado, setAdicionarEnviado] = useState<ItemJunto | null>(null);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const envio = useAccion();
  // Observaciones de un producto ya enviado a cocina (botón antes del precio).
  const [observarSolo, setObservarSolo] = useState<number[] | null>(null);
  // Quitar un producto de lo que ya se envió.
  const [eliminar, setEliminar] = useState(false);
  // Pasar la cuenta a otra mesa: al terminar se abre la mesa nueva.
  const [mover, setMover] = useState(false);
  const navegar = useNavigate();
  // Cobrar antes de servir, en su propia ventana.
  const [cobrarAntes, setCobrarAntes] = useState(false);
  const { rol } = useSesion();
  const puedeCaja = rol === 'cajero' || rol === 'admin';
  const confirmar = useConfirmar();
  const cancelacion = useAccion();
  const [vacia, setVacia] = useState(false);

  if (error && !cuenta) return <Aviso>{error}</Aviso>;
  if (cargando || !cuenta) return <div className="esqueleto" style={{ height: 300 }} />;

  const datos = [
    cuenta.zone,
    cuenta.capacity && `${cuenta.capacity} personas`,
    cuenta.waiter && `Mesero: ${cuenta.waiter}`,
    cuenta.openedAt && `Abierta desde ${hora(cuenta.openedAt)}`,
  ]
    .filter(Boolean)
    .join(' · ');

  const clave = (l: { p: Producto; extra: Personalizacion | null }) => claveDe(l.p.id, l.extra);

  const sumar = (p: Producto, extra: Personalizacion | null) =>
    setLineas((ls) => {
      const k = claveDe(p.id, extra);
      const i = ls.findIndex((l) => clave(l) === k);

      return i < 0
        ? [...ls, { p, n: 1, extra }]
        : ls.map((l, j) => (j === i ? { ...l, n: Math.min(99, l.n + 1) } : l));
    });

  const fijar = (k: string, v: number) => {
    if (v <= 0) setNotaAbierta(null);

    setLineas((ls) =>
      v <= 0
        ? ls.filter((l) => clave(l) !== k)
        : ls.map((l) => (clave(l) === k ? { ...l, n: v } : l)),
    );
  };

  // Nota para un producto (sin cebolla, bien asado…): va con ese producto a la cocina.
  const notaDe = (i: number, texto: string) =>
    setLineas((ls) =>
      ls.map((l, j) => {
        if (j !== i) return l;

        const extra: Personalizacion = {
          remove: l.extra?.remove ?? [],
          choices: l.extra?.choices ?? [],
          ...(texto ? { note: texto } : {}),
        };
        return { ...l, extra: sinCambios(extra) ? null : extra };
      }),
    );

  const cuantos = (id: number) => lineas.filter((l) => l.p.id === id).reduce((s, l) => s + l.n, 0);
  const porEnviar = lineas.reduce((s, l) => s + (l.p.price + extraDe(l.extra)) * l.n, 0);

  const enviar = () =>
    envio.ejecutar(async () => {
      const items = lineas.map((l) => ({
        productId: l.p.id,
        quantity: l.n,
        ...(l.extra
          ? {
              remove: l.extra.remove,
              choices: l.extra.choices.map((c) => ({ group: c.group, option: c.option })),
              ...(l.extra.note?.trim() ? { note: l.extra.note.trim() } : {}),
            }
          : {}),
      }));
      await salon.pedirEnMesa(n, items, '');
      avisar(`Pedido enviado a cocina para la mesa ${n}`);
      setLineas([]);
      setNotaAbierta(null);
      setErrorEnvio(null);
      recargar();
    }, setErrorEnvio);

  // Al cobrar, la mesa queda libre: se borra de una vez lo marcado y la cuenta, sin esperar a que recargue.
  const cobrada = () => {
    setLineas([]);
    setNotaAbierta(null);
    setErrorEnvio(null);
    setVacia(true);
    recargar().finally(() => setVacia(false));
  };

  const vista = vacia ? { ...cuenta, orders: [], total: 0, subtotal: 0, inc: 0 } : cuenta;

  const enCocina = vista.orders.some(
    (o) => o.status === 'RECIBIDO' || o.status === 'EN_PREPARACION',
  );

  // Adiciones para un producto que ya está en la cuenta: solo se mandan los platos que cambiaron.
  const ponerAdiciones = async (g: ItemJunto, us: Eleccion[][]) => {
    const antes = JSON.stringify(
      adicionesDe(g.it.custom)
        .map((a) => a.option)
        .sort(),
    );

    const porPedido = new Map<
      number,
      Map<string, { lineId: number; quantity: number; addons: string[] }>
    >();

    editablesDe(g).forEach(({ id, lineId }, i) => {
      const addons = us[i].map((a) => a.option).sort();
      const k = JSON.stringify(addons);
      if (k === antes) return;

      const m =
        porPedido.get(id) ??
        new Map<string, { lineId: number; quantity: number; addons: string[] }>();
      const x = m.get(lineId + k);
      m.set(lineId + k, { lineId, addons, quantity: (x?.quantity ?? 0) + 1 });
      porPedido.set(id, m);
    });

    try {
      for (const [id, m] of porPedido) await pedidos.ponerAdiciones(id, [...m.values()]);
      avisar('Adiciones guardadas. Cocina ya las ve');
    } finally {
      await recargar();
    }
  };

  // Cancela todo lo que la mesa tiene abierto (solo caja y administrador).
  const cancelar = async () => {
    const ps = vista.orders;
    const pagado = ps.filter((o) => o.paid).reduce((s, o) => s + o.total, 0);

    const motivo = await confirmar({
      titulo: `¿Cancelar todo el pedido de la mesa ${n}?`,
      peligro: true,
      icono: 'cerrar',
      boton: 'Sí, cancelar',
      texto: `${ps.map((o) => numPedido(o.id)).join(' + ')} · ${dinero(ps.reduce((s, o) => s + o.total, 0))}. La mesa queda libre.${pagado ? ` Ya pagaron ${dinero(pagado)}: recuerda devolver ese dinero.` : ''}`,
      campo: {
        label: 'Motivo (opcional)',
        placeholder: 'El cliente se fue, se acabó el producto…',
      },
    });
    if (motivo === false) return;

    cancelacion.ejecutar(async () => {
      const rs = await Promise.allSettled(
        ps.map((o) => pedidos.cancelar(o.id, typeof motivo === 'string' ? motivo : '')),
      );
      await recargar();

      if (rs.some((r) => r.status === 'rejected'))
        throw new Error('No se pudo cancelar todo. Revisa la cuenta e intenta de nuevo.');

      avisar(`Pedido de la mesa ${n} cancelado`);
    });
  };

  return (
    <>
      <Link to="/salon" className="btn btn-texto volver">
        <Icono n="atras" size={18} /> Mesas
      </Link>
      <div className="caja-cabeza">
        <div>
          <h1>
            Mesa {n}{' '}
            <span className={`punto ${vista.orders.length ? 'cerrado' : 'abierto'}`}>
              {vista.orders.length ? 'Ocupada' : 'Libre'}
            </span>
          </h1>
          {datos && <p className="muted">{datos}</p>}
        </div>
        {/* En el celular los productos se eligen en una ventana. */}
        <button
          className="btn btn-suave btn-grande solo-caja-movil"
          onClick={() => setAgregar(true)}
        >
          <Icono n="mas" size={18} /> Agregar productos
        </button>
      </div>

      <div className="caja-pos">
        <CajaProductos agregar={sumar} cuantos={cuantos} />

        <aside className="caja-cuenta" aria-label={`Cuenta de la mesa ${n}`}>
          {lineas.length > 0 && (
            <section className="caja-envio">
              <h2 className="caja-sub">Por enviar a cocina</h2>
              {lineas.map((l, i) => {
                const abierta = notaAbierta === i;
                const conNota = l.extra?.note?.trim();

                return (
                  <div key={i} className="caja-linea fuera-linea">
                    <Contador valor={l.n} cambiar={(v) => fijar(clave(l), v)} />
                    <div className="caja-linea-info">
                      <strong>{l.p.title}</strong>
                      <Frases c={l.extra ? { ...l.extra, note: undefined } : null} />
                      {!abierta && conNota && (
                        <span className="lleva-nota-txt">Nota: {conNota}</span>
                      )}
                    </div>
                    {!esAdicion(l.p) && (
                      <FlechaAdiciones
                        nombre={l.p.title}
                        tiene={adicionesDe(l.extra).length > 0}
                        abrir={() => setAdicionar(i)}
                      />
                    )}
                    <button
                      type="button"
                      className={`lleva-nota-btn ${conNota ? 'tiene' : ''}`}
                      aria-expanded={abierta}
                      aria-label={`Nota para ${l.p.title}`}
                      title="Nota para este producto"
                      onClick={() => setNotaAbierta(abierta ? null : i)}
                    >
                      <Icono n="nota" size={18} />
                    </button>
                    <b className="caja-precio">{dinero((l.p.price + extraDe(l.extra)) * l.n)}</b>
                    {abierta && (
                      <input
                        className="lleva-nota"
                        autoFocus
                        value={l.extra?.note ?? ''}
                        maxLength={MAX_NOTA}
                        placeholder={`Nota para ${l.p.title}: sin cebolla, bien asado…`}
                        onChange={(e) => notaDe(i, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            setNotaAbierta(null);
                          }
                        }}
                      />
                    )}
                  </div>
                );
              })}
              {errorEnvio && <Aviso>{errorEnvio}</Aviso>}
              <div className="caja-envio-acc">
                <button className="btn btn-borde" onClick={() => setLineas([])}>
                  Quitar todo
                </button>
                <button
                  className="btn btn-coral btn-grande"
                  disabled={envio.ocupado}
                  onClick={enviar}
                >
                  <Icono n="fuego" size={18} /> Enviar a cocina · {dinero(porEnviar)}
                </button>
              </div>
            </section>
          )}

          <section className="caja-items">
            <div className="caja-sub-fila">
              <h2 className="caja-sub">
                En la cuenta{' '}
                <span className="muted">
                  {vista.orders.length} {vista.orders.length === 1 ? 'pedido' : 'pedidos'}
                </span>
              </h2>
              {vista.orders.length > 0 && (
                <MenuMas titulo={`Mesa ${n}`}>
                  {(cerrar) => {
                    const op = (
                      texto: string,
                      icono: NombreIcono,
                      fn: () => void,
                      peligro = false,
                    ) => (
                      <button
                        type="button"
                        role="menuitem"
                        className={peligro ? 'peligro' : ''}
                        disabled={cancelacion.ocupado}
                        onClick={() => {
                          cerrar();
                          fn();
                        }}
                      >
                        <Icono n={icono} size={19} /> {texto}
                      </button>
                    );

                    return (
                      <>
                        {enCocina &&
                          vista.orders.some((o) => !o.paid) &&
                          op('Cobrar antes de servir', 'billete', () => setCobrarAntes(true))}
                        {op('Cambiar de mesa', 'mesa', () => setMover(true))}
                        {(puedeCaja || vista.orders.some(admiteEliminar)) && <hr />}
                        {vista.orders.some(admiteEliminar) &&
                          op('Eliminar producto', 'basura', () => setEliminar(true), true)}
                        {puedeCaja && op('Cancelar pedido', 'cerrar', cancelar, true)}
                      </>
                    );
                  }}
                </MenuMas>
              )}
            </div>
            {vista.orders.length === 0 ? (
              <Vacio icono="mesa">
                <strong>La mesa no tiene pedidos</strong>
                <span className="muted chico">Toca los productos para armar el pedido.</span>
              </Vacio>
            ) : (
              <EnCuenta
                orders={vista.orders}
                observar={setObservarSolo}
                adicionar={setAdicionarEnviado}
              />
            )}
          </section>

          {vista.orders.length > 0 && (
            <PanelCobro
              key={vista.orders.map((o) => `${o.id}${o.paid ? 'p' : ''}`).join('-')}
              mesa={n}
              cuenta={vista}
              pendiente={lineas.length > 0}
              listo={cobrada}
              pagada={recargar}
            />
          )}
        </aside>
      </div>

      {cobrarAntes && vista.orders.length > 0 && (
        <Hoja
          titulo="Cobrar antes de servir"
          icono="billete"
          tono="ok"
          sub={`Mesa ${n}`}
          cerrar={() => setCobrarAntes(false)}
        >
          <PanelCobro
            antes
            mesa={n}
            cuenta={vista}
            pendiente={lineas.length > 0}
            listo={() => {
              setCobrarAntes(false);
              cobrada();
            }}
            pagada={() => {
              setCobrarAntes(false);
              recargar();
            }}
          />
        </Hoja>
      )}
      {mover && (
        <CambiarMesa
          mesa={n}
          cerrar={() => setMover(false)}
          listo={(nueva) => navegar(`/mesa/${nueva}`, { replace: true })}
        />
      )}
      {eliminar && (
        <EliminarProducto
          ps={vista.orders}
          cerrar={() => setEliminar(false)}
          listo={() => {
            recargar();
          }}
        />
      )}
      {adicionar !== null && lineas[adicionar] && (
        <Adiciones
          nombre={lineas[adicionar].p.title}
          unidades={Array.from({ length: lineas[adicionar].n }, () =>
            adicionesDe(lineas[adicionar].extra),
          )}
          cerrar={() => setAdicionar(null)}
          guardar={(us) => {
            setNotaAbierta(null);
            setLineas((ls) => repartirAdiciones(ls, adicionar, us));
          }}
        />
      )}
      {adicionarEnviado && (
        <Adiciones
          nombre={adicionarEnviado.it.name}
          unidades={editablesDe(adicionarEnviado).map(() =>
            adicionesDe(adicionarEnviado.it.custom),
          )}
          cerrar={() => setAdicionarEnviado(null)}
          guardar={(us) => ponerAdiciones(adicionarEnviado, us)}
        />
      )}
      {observarSolo && (
        <Observaciones
          ps={vista.orders}
          solo={observarSolo}
          cerrar={() => setObservarSolo(null)}
          listo={() => {
            recargar();
          }}
        />
      )}
      {agregar && (
        <TomarPedido
          destino={{ tipo: 'mesa', mesa: n }}
          cerrar={() => setAgregar(false)}
          listo={() => {
            setAgregar(false);
            recargar();
          }}
        />
      )}
    </>
  );
}

/** Lo que ya pidió la mesa, como una sola lista: si piden otro igual se suma (2×), aunque sea en otro pedido. */
/** Las unidades de un producto de la cuenta que todavía admiten adiciones (siguen en cocina y sin pagar). */
const editablesDe = (g: ItemJunto) =>
  g.partes.flatMap(({ p, it }) =>
    admiteEliminar(p) && it.lineId
      ? Array.from({ length: it.quantity }, () => ({ id: p.id, lineId: it.lineId! }))
      : [],
  );

function EnCuenta({
  orders,
  observar,
  adicionar,
}: {
  orders: CuentaMesa['orders'];
  observar: (lineas: number[]) => void;
  adicionar: (g: ItemJunto) => void;
}) {
  // Si toda la mesa va igual, el estado sale una sola vez arriba; si no, en cada producto.
  const igual = new Set(orders.map((o) => `${o.status}${o.paid}`)).size === 1;

  const sellos = (
    partes: { estado: CuentaMesa['orders'][number]['status']; pagado: boolean; n: number }[],
  ) => {
    const total = partes.reduce((s, x) => s + x.n, 0);
    const pagados = partes.filter((x) => x.pagado).reduce((s, x) => s + x.n, 0);

    const estados = [...new Set(partes.map((x) => x.estado))].map((e) => ({
      e,
      n: partes.filter((x) => x.estado === e).reduce((s, x) => s + x.n, 0),
    }));

    return (
      <span className="caja-orden-estados">
        {pagados > 0 && (
          <span className="caja-pagado">
            <Icono n="check" size={13} /> {pagados < total && `${pagados} `}Pagado
          </span>
        )}
        {estados.map(({ e, n }) => (
          <span key={e} className={`caja-estado e-${e.toLowerCase()}`}>
            {estados.length > 1 && `${n} `}
            {ESTADO[e]}
          </span>
        ))}
      </span>
    );
  };

  return (
    <div className="caja-orden">
      <div className="caja-orden-cab">
        <span>{orders.map((o) => numPedido(o.id)).join(' + ')}</span>
        {igual && sellos([{ estado: orders[0].status, pagado: orders[0].paid, n: 1 }])}
      </div>
      {juntarItems(orders).map((g) => {
        const { clave, it, partes } = g;
        const conFlecha = !esAdicion({ category: it.category ?? '' }) && editablesDe(g).length > 0;

        const editables = partes.flatMap((x) =>
          admiteObservaciones(x.p) && x.it.lineId ? [x.it.lineId] : [],
        );
        const nota = it.custom?.note?.trim();

        return (
          <div
            key={clave}
            className={`caja-linea ${editables.length || conFlecha ? 'fuera-linea' : ''}`}
          >
            <span className="caja-cant">{it.quantity}×</span>
            <div className="caja-linea-info">
              <strong>{it.name}</strong>
              <Frases c={it.custom} />
              {!igual && (
                <div className="caja-linea-estados">
                  {sellos(
                    partes.map((x) => ({ estado: x.p.status, pagado: x.p.paid, n: x.it.quantity })),
                  )}
                </div>
              )}
            </div>
            {conFlecha && (
              <FlechaAdiciones
                nombre={it.name}
                tiene={adicionesDe(it.custom).length > 0}
                abrir={() => adicionar(g)}
              />
            )}
            {editables.length > 0 && (
              <button
                type="button"
                className={`lleva-nota-btn ${nota ? 'tiene' : ''}`}
                aria-label={`Observaciones de ${it.name}`}
                title="Observaciones de este producto"
                onClick={() => observar(editables)}
              >
                <Icono n="nota" size={18} />
              </button>
            )}
            <b className="caja-precio">{dinero(it.price * it.quantity)}</b>
          </div>
        );
      })}
      {orders
        .filter((o) => o.note)
        .map((o) => (
          <p key={o.id} className="caja-nota-orden">
            Nota{orders.length > 1 && ` ${numPedido(o.id)}`}: {o.note}
          </p>
        ))}
    </div>
  );
}

/** Billetes rápidos: los siguientes montos redondos que suele entregar el cliente. */
function billetes(total: number) {
  const r = (m: number) => Math.ceil(total / m) * m;

  return [...new Set([r(10_000), r(20_000), r(50_000), r(100_000)])]
    .filter((v) => v > total)
    .slice(0, 3);
}

/** Cobro de la mesa. Con `antes` cobra lo que cocina aún no termina y deja la mesa abierta (se abre desde los tres puntos). */
function PanelCobro({
  mesa,
  cuenta,
  pendiente,
  antes = false,
  listo,
  pagada,
}: {
  antes?: boolean;
  mesa: number;
  cuenta: CuentaMesa;
  pendiente: boolean;
  listo: () => void;
  pagada: () => void;
}) {
  const { negocio } = useNegocio();
  const medios = negocio?.paymentMethods?.length ? negocio.paymentMethods : METODOS;
  const [elegido, setElegido] = useState<MetodoPago | null>(null);
  const pago = elegido && medios.includes(elegido) ? elegido : medios[0];
  const { subtotal } = cuenta;
  // En el local no se cobra propina.
  const total = cuenta.total;

  // Efectivo: cuánto entregó el cliente, para calcular las vueltas (no se guarda en el servidor).
  const [recibido, setRecibido] = useState<number | 'otro' | null>(null);
  const [otro, setOtro] = useState('');
  const entregado = recibido === 'otro' ? (otro ? Number(otro) : null) : recibido;
  const vueltas = entregado != null ? entregado - total : null;

  useEffect(() => {
    setRecibido(null);
    setOtro('');
  }, [total, pago]);

  const [error, setError] = useState<string | null>(null);
  const [obs, setObs] = useState('');
  const { ocupado, ejecutar } = useAccion();
  const falta = pago === 'EFECTIVO' && vueltas != null && vueltas < 0;
  // Cuando ya se sirvió y todo está pagado, solo queda liberar la mesa.
  const porCobrar = cuenta.orders.some((o) => !o.paid);

  const enCocina = cuenta.orders.some(
    (o) => o.status === 'RECIBIDO' || o.status === 'EN_PREPARACION',
  );
  // Cobrar cierra la mesa: si cocina aún tiene algo, toca esperar o usar «Cobrar antes de servir».
  const espera = enCocina && !antes;
  const yaPagado = cuenta.paidTotal ?? 0;

  const cobrar = () => {
    setError(null);

    ejecutar(async () => {
      if (antes) {
        const r = await salon.prepagarMesa(mesa, pago, obs.trim());

        avisar(
          `Mesa ${mesa}: pagó ${dinero(r.total)} en ${PAGO[r.paymentMethod]} antes de servir. Sigue abierta.`,
        );
        pagada();
        return;
      }

      const r = await salon.facturar(mesa, pago, 0, obs.trim());

      avisar(
        porCobrar
          ? `Mesa ${mesa} cobrada: ${dinero(r.total)} en ${PAGO[r.paymentMethod]}. Quedó libre.`
          : `Mesa ${mesa} liberada. Ya estaba pagada.`,
      );
      listo();
    }, setError);
  };

  // Todo pagado: no se vuelve a cobrar, solo se libera la mesa cuando ya se sirvió.
  if (!porCobrar) {
    return (
      <section className="caja-cobro" aria-label="Cobrar">
        <div className="caja-totales">
          <div className="linea caja-total">
            <span>Ya pagado</span>
            <strong>{dinero(yaPagado)}</strong>
          </div>
        </div>
        <p className="caja-pagada">
          <Icono n="check" size={16} /> La mesa ya pagó todo lo que pidió.
        </p>
        {enCocina && (
          <p className="caja-aviso">
            <Icono n="info" size={16} /> Cocina todavía está con el pedido. Libera la mesa cuando ya
            se haya servido.
          </p>
        )}
        {pendiente && (
          <p className="caja-aviso">
            <Icono n="info" size={16} /> Hay productos sin enviar a cocina. Envíalos o quítalos
            antes de liberar la mesa.
          </p>
        )}
        {error && <Aviso>{error}</Aviso>}
        <div className="caja-cobrar-pie">
          <Deslizar
            texto={`Desliza para liberar la mesa ${mesa}`}
            icono="mesa"
            disabled={ocupado || pendiente || enCocina}
            alConfirmar={cobrar}
          />
          <p className="muted chico caja-pie">No se cobra otra vez: solo queda libre.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="caja-cobro" aria-label="Cobrar">
      <div className="caja-totales">
        <div className="linea">
          <span>Subtotal</span>
          <span>{dinero(subtotal)}</span>
        </div>
        {cuenta.inc > 0 && (
          <div className="linea">
            <span>Impuesto al consumo</span>
            <span>{dinero(cuenta.inc)}</span>
          </div>
        )}
        {yaPagado > 0 && (
          <div className="linea">
            <span>Ya pagado antes</span>
            <span>{dinero(yaPagado)}</span>
          </div>
        )}
        <div className="linea caja-total">
          <span>{yaPagado > 0 ? 'Falta por cobrar' : 'Total'}</span>
          <strong>{dinero(total)}</strong>
        </div>
      </div>

      <div className="caja-bloque">
        <span className="caja-etiqueta" id="caja-pago">
          ¿Cómo paga?
        </span>
        <div className="caja-opciones caja-metodos" role="group" aria-labelledby="caja-pago">
          {medios.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={pago === m}
              className={pago === m ? 'sel' : ''}
              onClick={() => setElegido(m)}
            >
              {PAGO[m]}
            </button>
          ))}
        </div>
      </div>

      {pago === 'EFECTIVO' && (
        <div className="caja-bloque">
          <span className="caja-etiqueta" id="caja-recibido">
            Recibido
          </span>
          <div className="caja-opciones caja-billetes" role="group" aria-labelledby="caja-recibido">
            <button
              type="button"
              aria-pressed={recibido === total}
              className={recibido === total ? 'sel' : ''}
              onClick={() => setRecibido(total)}
            >
              Exacto
            </button>
            {billetes(total).map((b) => (
              <button
                key={b}
                type="button"
                aria-pressed={recibido === b}
                className={recibido === b ? 'sel' : ''}
                onClick={() => setRecibido(b)}
              >
                {dinero(b)}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={recibido === 'otro'}
              className={recibido === 'otro' ? 'sel' : ''}
              onClick={() => setRecibido('otro')}
            >
              Otro
            </button>
          </div>
          {recibido === 'otro' && (
            <div style={{ marginTop: 8 }}>
              <CampoDinero
                valor={otro}
                cambiar={setOtro}
                placeholder="¿Cuánto entregó?"
                autoFocus
              />
            </div>
          )}
          {vueltas != null && (
            <div className={`caja-vueltas ${falta ? 'falta' : ''}`} role="status">
              <span>{falta ? 'Faltan' : 'Vueltas'}</span>
              <strong>{dinero(Math.abs(vueltas))}</strong>
            </div>
          )}
        </div>
      )}

      <label className="caja-bloque caja-obs">
        <span className="caja-etiqueta">
          Observaciones <span className="muted">(opcional)</span>
        </span>
        <textarea
          value={obs}
          onChange={(e) => setObs(e.target.value)}
          maxLength={200}
          rows={2}
          placeholder="Agregar observaciones"
        />
      </label>

      {pendiente && (
        <p className="caja-aviso">
          <Icono n="info" size={16} /> Hay productos sin enviar a cocina. Envíalos o quítalos antes
          de cobrar.
        </p>
      )}
      {error && <Aviso>{error}</Aviso>}
      <div className="caja-cobrar-pie">
        <Deslizar
          texto={`Desliza para cobrar ${dinero(total)}`}
          icono="billete"
          disabled={ocupado || pendiente || falta || espera}
          alConfirmar={cobrar}
        />
        <p className="muted chico caja-pie">
          {antes
            ? 'La mesa sigue abierta hasta que se sirva.'
            : espera
              ? 'Se activa cuando cocina termine el pedido.'
              : 'Al cobrar, la mesa queda libre.'}
        </p>
      </div>
    </section>
  );
}
