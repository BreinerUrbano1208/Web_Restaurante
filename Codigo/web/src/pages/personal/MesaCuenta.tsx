import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { salon } from '../../api/endpoints';
import type { CuentaMesa, MetodoPago, Pedido, Personalizacion, Producto } from '../../api/types';
import { avisar } from '../../components/Avisos';
import CajaProductos from '../../components/CajaProductos';
import Deslizar from '../../components/Deslizar';
import Frases from '../../components/Frases';
import Icono from '../../components/Icono';
import Observaciones, { admiteObservaciones } from '../../components/Observaciones';
import TomarPedido from '../../components/TomarPedido';
import { Aviso, CampoDinero, Contador, Vacio } from '../../components/ui';
import { dinero, ESTADO, hora, METODOS, numPedido, PAGO } from '../../lib/format';
import { useAccion, useDatos } from '../../lib/hooks';
import { useBorradorMesa } from '../../lib/borradorMesa';
import { esAgregado } from '../../lib/mesas';
import { claveDe, extraDe, MAX_NOTA, vacia as sinCambios } from '../../lib/personalizar';
import { useNegocio } from '../../state/negocio';

interface Linea { p: Producto; n: number; extra: Personalizacion | null }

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
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const envio = useAccion();
  // Pedido ya enviado al que se le están poniendo observaciones.
  const [observar, setObservar] = useState<Pedido | null>(null);
  const [vacia, setVacia] = useState(false);

  if (error && !cuenta) return <Aviso>{error}</Aviso>;
  if (cargando || !cuenta) return <div className="esqueleto" style={{ height: 300 }} />;

  const datos = [cuenta.zone, cuenta.capacity && `${cuenta.capacity} personas`, cuenta.waiter && `Mesero: ${cuenta.waiter}`,
    cuenta.openedAt && `Abierta desde ${hora(cuenta.openedAt)}`].filter(Boolean).join(' · ');

  const clave = (l: { p: Producto; extra: Personalizacion | null }) => claveDe(l.p.id, l.extra);
  const sumar = (p: Producto, extra: Personalizacion | null) => setLineas((ls) => {
    const k = claveDe(p.id, extra);
    const i = ls.findIndex((l) => clave(l) === k);
    return i < 0 ? [...ls, { p, n: 1, extra }] : ls.map((l, j) => (j === i ? { ...l, n: Math.min(99, l.n + 1) } : l));
  });
  const fijar = (k: string, v: number) => {
    if (v <= 0) setNotaAbierta(null);
    setLineas((ls) => (v <= 0 ? ls.filter((l) => clave(l) !== k) : ls.map((l) => (clave(l) === k ? { ...l, n: v } : l))));
  };
  // Nota para un producto (sin cebolla, bien asado…): va con ese producto a la cocina.
  const notaDe = (i: number, texto: string) => setLineas((ls) => ls.map((l, j) => {
    if (j !== i) return l;
    const extra: Personalizacion = { remove: l.extra?.remove ?? [], choices: l.extra?.choices ?? [], ...(texto ? { note: texto } : {}) };
    return { ...l, extra: sinCambios(extra) ? null : extra };
  }));
  const cuantos = (id: number) => lineas.filter((l) => l.p.id === id).reduce((s, l) => s + l.n, 0);
  const porEnviar = lineas.reduce((s, l) => s + (l.p.price + extraDe(l.extra)) * l.n, 0);
  const enviar = () => envio.ejecutar(async () => {
    const items = lineas.map((l) => ({ productId: l.p.id, quantity: l.n, ...(l.extra ? { remove: l.extra.remove, choices: l.extra.choices.map((c) => ({ group: c.group, option: c.option })), ...(l.extra.note?.trim() ? { note: l.extra.note.trim() } : {}) } : {}) }));
    await salon.pedirEnMesa(n, items, '');
    avisar(`Pedido enviado a cocina para la mesa ${n}`);
    setLineas([]); setNotaAbierta(null); setErrorEnvio(null);
    recargar();
  }, setErrorEnvio);

  // Al cobrar, la mesa queda libre: se borra de una vez lo marcado y la cuenta, sin esperar a que recargue.
  const cobrada = () => {
    setLineas([]); setNotaAbierta(null); setErrorEnvio(null);
    setVacia(true);
    recargar().finally(() => setVacia(false));
  };
  const vista = vacia ? { ...cuenta, orders: [], total: 0, subtotal: 0, inc: 0 } : cuenta;

  return (
    <>
      <Link to="/salon" className="btn btn-texto volver"><Icono n="atras" size={18} /> Mesas</Link>
      <div className="caja-cabeza">
        <div>
          <h1>Mesa {n} <span className={`punto ${vista.orders.length ? 'cerrado' : 'abierto'}`}>{vista.orders.length ? 'Ocupada' : 'Libre'}</span></h1>
          {datos && <p className="muted">{datos}</p>}
        </div>
        {/* En el celular los productos se eligen en una ventana. */}
        <button className="btn btn-suave btn-grande solo-caja-movil" onClick={() => setAgregar(true)}><Icono n="mas" size={18} /> Agregar productos</button>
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
                      <strong>{l.p.title}</strong><Frases c={l.extra ? { ...l.extra, note: undefined } : null} />
                      {!abierta && conNota && <span className="lleva-nota-txt">Nota: {conNota}</span>}
                    </div>
                    <button type="button" className={`lleva-nota-btn ${conNota ? 'tiene' : ''}`} aria-expanded={abierta}
                      aria-label={`Nota para ${l.p.title}`} title="Nota para este producto" onClick={() => setNotaAbierta(abierta ? null : i)}>
                      <Icono n="nota" size={18} />
                    </button>
                    <b className="caja-precio">{dinero((l.p.price + extraDe(l.extra)) * l.n)}</b>
                    {abierta && (
                      <input className="lleva-nota" autoFocus value={l.extra?.note ?? ''} maxLength={MAX_NOTA} placeholder={`Nota para ${l.p.title}: sin cebolla, bien asado…`}
                        onChange={(e) => notaDe(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setNotaAbierta(null); } }} />
                    )}
                  </div>
                );
              })}
              {errorEnvio && <Aviso>{errorEnvio}</Aviso>}
              <div className="caja-envio-acc">
                <button className="btn btn-borde" onClick={() => setLineas([])}>Quitar todo</button>
                <button className="btn btn-coral btn-grande" disabled={envio.ocupado} onClick={enviar}><Icono n="fuego" size={18} /> Enviar a cocina · {dinero(porEnviar)}</button>
              </div>
            </section>
          )}

          <section className="caja-items">
            <h2 className="caja-sub">En la cuenta <span className="muted">{vista.orders.length} {vista.orders.length === 1 ? 'pedido' : 'pedidos'}</span></h2>
            {vista.orders.length === 0 ? (
              <Vacio icono="mesa"><strong>La mesa no tiene pedidos</strong><span className="muted chico">Toca los productos para armar el pedido.</span></Vacio>
            ) : vista.orders.map((o) => (
              <div key={o.id} className="caja-orden">
                <div className="caja-orden-cab">
                  <span>{numPedido(o.id)}{esAgregado(o, vista.orders) ? ' · agregado' : ''}</span>
                  <span className="caja-orden-estados">{o.paid && <span className="caja-pagado"><Icono n="check" size={13} /> Pagado</span>}<span className={`caja-estado e-${o.status.toLowerCase()}`}>{ESTADO[o.status]}</span></span>
                </div>
                {o.items.map((it, i) => (
                  <div key={i} className="caja-linea">
                    <span className="caja-cant">{it.quantity}×</span>
                    <div className="caja-linea-info"><strong>{it.name}</strong><Frases c={it.custom} /></div>
                    <b className="caja-precio">{dinero(it.price * it.quantity)}</b>
                  </div>
                ))}
                {o.note && <p className="caja-nota-orden">Nota: {o.note}</p>}
                {admiteObservaciones(o) && <button type="button" className="btn btn-borde btn-chico obs-abrir" onClick={() => setObservar(o)}><Icono n="nota" size={16} /> Observaciones</button>}
              </div>
            ))}
          </section>

          {vista.orders.length > 0 && <PanelCobro key={vista.orders.map((o) => `${o.id}${o.paid ? 'p' : ''}`).join('-')} mesa={n} cuenta={vista} pendiente={lineas.length > 0} listo={cobrada} pagada={recargar} />}
        </aside>
      </div>

      {observar && <Observaciones ps={[observar]} cerrar={() => setObservar(null)} listo={() => { recargar(); }} />}
      {agregar && <TomarPedido destino={{ tipo: 'mesa', mesa: n }} cerrar={() => setAgregar(false)} listo={() => { setAgregar(false); recargar(); }} />}
    </>
  );
}

/** Billetes rápidos: los siguientes montos redondos que suele entregar el cliente. */
function billetes(total: number) {
  const r = (m: number) => Math.ceil(total / m) * m;
  return [...new Set([r(10_000), r(20_000), r(50_000), r(100_000)])].filter((v) => v > total).slice(0, 3);
}

function PanelCobro({ mesa, cuenta, pendiente, listo, pagada }: { mesa: number; cuenta: CuentaMesa; pendiente: boolean; listo: () => void; pagada: () => void }) {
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
  useEffect(() => { setRecibido(null); setOtro(''); }, [total, pago]);

  // El cobro cierra la mesa: se toca dos veces para no cobrar por error.
  const [confirmar, setConfirmar] = useState(false);
  useEffect(() => { if (!confirmar) return; const t = setTimeout(() => setConfirmar(false), 12000); return () => clearTimeout(t); }, [confirmar]);
  const [error, setError] = useState<string | null>(null);
  const [obs, setObs] = useState('');
  const { ocupado, ejecutar } = useAccion();
  const falta = pago === 'EFECTIVO' && vueltas != null && vueltas < 0;
  // Cobrar antes de servir: si cocina todavía tiene algo de la mesa, se cobra sin cerrarla.
  // Cuando ya se sirvió y todo está pagado, solo queda liberar la mesa.
  const porCobrar = cuenta.orders.some((o) => !o.paid);
  const enCocina = cuenta.orders.some((o) => o.status === 'RECIBIDO' || o.status === 'EN_PREPARACION');
  const anticipado = porCobrar && enCocina;
  const yaPagado = cuenta.paidTotal ?? 0;

  const cobrar = () => {
    if (!confirmar) { setConfirmar(true); return; }
    ejecutar(async () => {
      if (anticipado) {
        const r = await salon.prepagarMesa(mesa, pago, obs.trim());
        avisar(`Mesa ${mesa}: pagó ${dinero(r.total)} en ${PAGO[r.paymentMethod]} antes de servir. Sigue abierta.`);
        setConfirmar(false);
        pagada();
        return;
      }
      const r = await salon.facturar(mesa, pago, 0, obs.trim());
      avisar(porCobrar ? `Mesa ${mesa} cobrada: ${dinero(r.total)} en ${PAGO[r.paymentMethod]}. Quedó libre.` : `Mesa ${mesa} liberada. Ya estaba pagada.`);
      setConfirmar(false);
      listo();
    }, (m) => { setError(m); setConfirmar(false); });
  };

  // Todo pagado: no se vuelve a cobrar, solo se libera la mesa cuando ya se sirvió.
  if (!porCobrar) {
    return (
      <section className="caja-cobro" aria-label="Cobrar">
        <div className="caja-totales">
          <div className="linea caja-total"><span>Ya pagado</span><strong>{dinero(yaPagado)}</strong></div>
        </div>
        <p className="caja-pagada"><Icono n="check" size={16} /> La mesa ya pagó todo lo que pidió.</p>
        {enCocina && <p className="caja-aviso"><Icono n="info" size={16} /> Cocina todavía está con el pedido. Libera la mesa cuando ya se haya servido.</p>}
        {pendiente && <p className="caja-aviso"><Icono n="info" size={16} /> Hay productos sin enviar a cocina. Envíalos o quítalos antes de liberar la mesa.</p>}
        {error && <Aviso>{error}</Aviso>}
        <div className="caja-cobrar-pie">
          {confirmar && !(ocupado || pendiente || enCocina) ? (
            <div className="caja-confirmar">
              <Deslizar texto={`Desliza para liberar la mesa ${mesa}`} icono="mesa" alConfirmar={cobrar} />
              <button type="button" className="btn btn-texto btn-chico" onClick={() => setConfirmar(false)}>Cancelar</button>
            </div>
          ) : (
            <button className="btn btn-primario btn-grande caja-cobrar" disabled={ocupado || pendiente || enCocina} onClick={cobrar}>
              <Icono n="mesa" size={18} /> Liberar mesa {mesa}
            </button>
          )}
          <p className="muted chico caja-pie">No se cobra otra vez: solo queda libre.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="caja-cobro" aria-label="Cobrar">
      <div className="caja-totales">
        <div className="linea"><span>Subtotal</span><span>{dinero(subtotal)}</span></div>
        {cuenta.inc > 0 && <div className="linea"><span>Impuesto al consumo</span><span>{dinero(cuenta.inc)}</span></div>}
        {yaPagado > 0 && <div className="linea"><span>Ya pagado antes</span><span>{dinero(yaPagado)}</span></div>}
        <div className="linea caja-total"><span>{yaPagado > 0 ? 'Falta por cobrar' : 'Total'}</span><strong>{dinero(total)}</strong></div>
      </div>

      <div className="caja-bloque">
        <span className="caja-etiqueta" id="caja-pago">¿Cómo paga?</span>
        <div className="caja-opciones caja-metodos" role="group" aria-labelledby="caja-pago">
          {medios.map((m) => <button key={m} type="button" aria-pressed={pago === m} className={pago === m ? 'sel' : ''} onClick={() => setElegido(m)}>{PAGO[m]}</button>)}
        </div>
      </div>

      {pago === 'EFECTIVO' && (
        <div className="caja-bloque">
          <span className="caja-etiqueta" id="caja-recibido">Recibido</span>
          <div className="caja-opciones caja-billetes" role="group" aria-labelledby="caja-recibido">
            <button type="button" aria-pressed={recibido === total} className={recibido === total ? 'sel' : ''} onClick={() => setRecibido(total)}>Exacto</button>
            {billetes(total).map((b) => <button key={b} type="button" aria-pressed={recibido === b} className={recibido === b ? 'sel' : ''} onClick={() => setRecibido(b)}>{dinero(b)}</button>)}
            <button type="button" aria-pressed={recibido === 'otro'} className={recibido === 'otro' ? 'sel' : ''} onClick={() => setRecibido('otro')}>Otro</button>
          </div>
          {recibido === 'otro' && <div style={{ marginTop: 8 }}><CampoDinero valor={otro} cambiar={setOtro} placeholder="¿Cuánto entregó?" autoFocus /></div>}
          {vueltas != null && (
            <div className={`caja-vueltas ${falta ? 'falta' : ''}`} role="status">
              <span>{falta ? 'Faltan' : 'Vueltas'}</span><strong>{dinero(Math.abs(vueltas))}</strong>
            </div>
          )}
        </div>
      )}

      <label className="caja-bloque caja-obs">
        <span className="caja-etiqueta">Observaciones <span className="muted">(opcional)</span></span>
        <textarea value={obs} onChange={(e) => setObs(e.target.value)} maxLength={200} rows={2} placeholder="Agregar observaciones" />
      </label>

      {pendiente && <p className="caja-aviso"><Icono n="info" size={16} /> Hay productos sin enviar a cocina. Envíalos o quítalos antes de cobrar.</p>}
      {error && <Aviso>{error}</Aviso>}
      <div className="caja-cobrar-pie">
        {confirmar && !(ocupado || pendiente || falta) ? (
          <div className="caja-confirmar">
            <Deslizar texto={`Desliza para cobrar ${dinero(total)}${anticipado ? '' : ' y liberar la mesa'}`} icono="billete" alConfirmar={cobrar} />
            <button type="button" className="btn btn-texto btn-chico" onClick={() => setConfirmar(false)}>Cancelar</button>
          </div>
        ) : (
          <button className="btn btn-primario btn-grande caja-cobrar" disabled={ocupado || pendiente || falta} onClick={cobrar}>
            <Icono n="cuenta" size={18} />
            {`Cobrar ${dinero(total)}${anticipado ? ' antes de servir' : ''} · ${PAGO[pago]}`}
          </button>
        )}
        <p className="muted chico caja-pie">{anticipado ? 'Cocina sigue con el pedido y la mesa sigue abierta hasta que se sirva.' : 'Al cobrar, la mesa queda libre.'}</p>
      </div>
    </section>
  );
}
