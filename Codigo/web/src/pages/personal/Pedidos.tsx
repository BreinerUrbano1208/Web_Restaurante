import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { admin, pedidos, publico } from '../../api/endpoints';
import type { Estado, MetodoPago, Pedido, Repartidor, TipoPedido } from '../../api/types';
import { avisar, useConfirmar } from '../../components/Avisos';
import Icono, { type NombreIcono } from '../../components/Icono';
import GrupoMesa from '../../components/GrupoMesa';
import PedidoCard, { enlaceMapa } from '../../components/PedidoCard';
import { Aviso, Campo, CampoDinero, Hoja, Opcion, Vacio } from '../../components/ui';
import { dinero, METODOS, PAGO, numPedido } from '../../lib/format';
import { useAccion, useAvisoNuevos, useDatos } from '../../lib/hooks';
import { agruparPorMesa, esAgregado, mesaCompleta, otrosDeMesa } from '../../lib/mesas';
import { porSalida } from '../../lib/ordenPedidos';
import { useNegocio } from '../../state/negocio';
import { useSesion } from '../../state/sesion';

const ICONO_PAGO: Record<MetodoPago, NombreIcono> = { EFECTIVO: 'billete', TARJETA: 'tarjeta', NEQUI: 'celular', DAVIPLATA: 'celular', BREB: 'celular' };

type Filtro = 'todos' | TipoPedido;
const FILTROS: { f: Filtro; texto: string; icono: NombreIcono }[] = [
  { f: 'todos', texto: 'Todos', icono: 'cubiertos' },
  { f: 'recoger', texto: 'Recoger', icono: 'bolsa' },
  { f: 'domicilio', texto: 'Domicilio', icono: 'moto' },
  { f: 'mesa', texto: 'Mesas', icono: 'mesa' },
];
const CARRILES: { estado: Estado; titulo: string; icono: NombreIcono; tono: number }[] = [
  { estado: 'LISTO', titulo: 'Listos: entregar o despachar', icono: 'check', tono: 2 },
  { estado: 'EN_CAMINO', titulo: 'En camino', icono: 'moto', tono: 5 },
  { estado: 'RECIBIDO', titulo: 'Recibidos', icono: 'campana', tono: 4 },
  { estado: 'EN_PREPARACION', titulo: 'En la plancha', icono: 'fuego', tono: 0 },
];

/** Menú "Más" con las acciones secundarias de un pedido. */
function MenuMas({ children }: { children: (cerrar: () => void) => ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const f = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener('mousedown', f);
    return () => document.removeEventListener('mousedown', f);
  }, [abierto]);
  return (
    <div className="menu-mas" ref={ref}>
      <button className="btn btn-borde btn-icono" style={{ width: 44, height: 44 }} onClick={() => setAbierto(!abierto)} aria-label="Más opciones" aria-expanded={abierto}>
        <Icono n="puntos" />
      </button>
      {abierto && <div className="menu-mas-lista" role="menu">{children(() => setAbierto(false))}</div>}
    </div>
  );
}

// Pedidos activos para cajero y administrador (como OrdersScreen.kt + StaffPickup.kt).
export default function Pedidos() {
  const { rol } = useSesion();
  const puedeCaja = rol === 'cajero' || rol === 'admin';
  const { datos, setDatos, error, cargando } = useDatos(() => pedidos.activos(), 6000);
  const jornada = useDatos(publico.jornada, 30_000);
  const { ocupado, ejecutar } = useAccion();
  const confirmar = useConfirmar();
  // Desde Salón se llega con ?tipo=recoger o ?tipo=domicilio.
  const tipo = useSearchParams()[0].get('tipo');
  const [filtro, setFiltro] = useState<Filtro>(() => FILTROS.find((x) => x.f === tipo)?.f ?? 'todos');
  const [despachar, setDespachar] = useState<Pedido | null>(null);
  const [cobrar, setCobrar] = useState<{ p: Pedido; entregar: boolean } | null>(null);
  // El cajero oye los audios de components/Sonidos.tsx; aquí solo queda el pitido del administrador.
  useAvisoNuevos(rol === 'admin' ? datos?.map((p) => p.id) : undefined);

  const reemplazar = (n: Pedido) => setDatos((ds) => (ds ?? []).map((x) => (x.id === n.id ? n : x))
    .filter((x) => !['ENTREGADO', 'CANCELADO'].includes(x.status)));

  const lista = (datos ?? []).filter((p) => filtro === 'todos' || p.type === filtro).sort((a, b) => a.createdAt - b.createdAt);

  const hacer = (_p: Pedido, fn: () => Promise<Pedido>, msg: string) => ejecutar(async () => { reemplazar(await fn()); avisar(msg); });

  const cancelar = async (p: Pedido) => {
    const motivo = await confirmar({
      titulo: `¿Cancelar el pedido ${numPedido(p.id)}?`, peligro: true, icono: 'cerrar', boton: 'Sí, cancelar',
      texto: `${p.customerName} · ${dinero(p.total)}. El cliente verá el motivo.`,
      campo: { label: 'Motivo (opcional)', placeholder: 'Se acabó el producto, el cliente no contesta…' },
    });
    if (motivo === false) return;
    hacer(p, () => pedidos.cancelar(p.id, typeof motivo === 'string' ? motivo : ''), `Pedido ${numPedido(p.id)} cancelado`);
  };

  /** El siguiente paso de cada pedido: un solo botón grande. */
  const principal = (p: Pedido) => {
    const b = (texto: string, icono: NombreIcono, fn: () => void, clase = 'btn-primario') =>
      <button className={`btn ${clase}`} style={{ minHeight: 44 }} disabled={ocupado} onClick={fn}><Icono n={icono} size={18} /> {texto}</button>;
    // Ya le llegó a cocina como nuevo: es cocina quien lo pasa a la plancha.
    if (p.status === 'RECIBIDO') return <button className="btn btn-suave" style={{ minHeight: 44 }} disabled><Icono n="reloj" size={18} /> Esperando a cocina</button>;
    if (p.status === 'EN_PREPARACION') return b('Marcar listo', 'check', () => hacer(p, () => pedidos.cambiarEstado(p.id, 'LISTO'), `${numPedido(p.id)} listo`), 'btn-suave');
    if (p.status === 'LISTO' && p.type === 'domicilio' && puedeCaja) return b('Despachar', 'moto', () => setDespachar(p));
    if (p.status === 'LISTO' && p.type === 'mesa' && !p.servedAt) return b('Ya se sirvió', 'mesa', () => hacer(p, () => pedidos.servido(p.id), `Mesa ${p.tableNumber} servida`));
    if ((p.status === 'LISTO' && p.type === 'recoger') || p.status === 'EN_CAMINO') {
      if (p.paid) return b('Entregado', 'check', () => hacer(p, () => pedidos.cambiarEstado(p.id, 'ENTREGADO'), `${numPedido(p.id)} entregado`));
      if (puedeCaja) return b(`Cobrar y entregar · ${dinero(p.total)}`, 'billete', () => setCobrar({ p, entregar: true }));
      return <button className="btn btn-suave" style={{ minHeight: 44 }} disabled><Icono n="billete" size={18} /> Falta que caja cobre</button>;
    }
    if (p.type === 'mesa') return <Link className="btn btn-suave" style={{ minHeight: 44 }} to={`/mesa/${p.tableNumber}`}><Icono n="cuenta" size={18} /> Cuenta de la mesa</Link>;
    return null;
  };

  const total = lista.reduce((s, p) => s + p.total, 0);

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Pedidos</h1>
          <p className="sub">{lista.length} activos · {dinero(total)} · se actualiza solo</p>
        </div>
      </div>
      <div className="filtros-pedidos" role="tablist">
        {FILTROS.map(({ f, texto, icono }) => (
          <button key={f} role="tab" aria-selected={filtro === f} className={`filtro ${filtro === f ? 'sel' : ''}`} onClick={() => setFiltro(f)}>
            <span className="ico"><Icono n={icono} size={16} /></span>{texto}
            <span className="n">{(datos ?? []).filter((p) => f === 'todos' || p.type === f).length}</span>
          </button>
        ))}
      </div>

      {jornada.datos && !jornada.datos.open && (
        <Aviso tipo="info"><Icono n="info" size={18} /> La jornada está cerrada: los clientes no pueden pedir. {puedeCaja && <Link to="/caja" className="btn btn-primario btn-chico">Abrir jornada</Link>}</Aviso>
      )}
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos && <div className="grid">{[0, 1, 2].map((i) => <div key={i} className="esqueleto" style={{ height: 240 }} />)}</div>}
      {datos && lista.length === 0 && <Vacio icono="bolsa"><strong>No hay pedidos activos</strong>Cuando entre uno, suena un aviso.</Vacio>}

      {CARRILES.map((c) => {
        const ps = lista.filter((p) => p.status === c.estado);
        if (c.estado === 'LISTO') ps.sort(porSalida);
        if (!ps.length) return null;
        return (
          <section key={c.estado} className="carril">
            <h2><span className={`opcion-ico tono-${c.tono}`} style={{ width: 34, height: 34, borderRadius: 11 }}><Icono n={c.icono} size={17} /></span>{c.titulo}<span className="cuenta" style={{ fontSize: '.8rem' }}>{ps.length}</span></h2>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))' }}>
              {agruparPorMesa(ps).map((g) => (
                <GrupoMesa key={g[0].id} mesa={g[0].tableNumber} cuantos={g.length} completa={mesaCompleta(g[0], datos ?? [])}>{g.map((p) => (
                <PedidoCard key={p.id} p={p} agregado={esAgregado(p, datos ?? [])} otros={otrosDeMesa(p, datos ?? [])}>
                  <div className="pie-pedido" style={{ width: '100%' }}>
                    {principal(p)}
                    <MenuMas>
                      {(cerrar) => (
                        <>
                          {p.type === 'mesa' && <Link to={`/mesa/${p.tableNumber}`} onClick={cerrar}><Icono n="cuenta" size={17} /> Ver cuenta de la mesa {p.tableNumber}</Link>}
                          {p.phone && <a href={`tel:${p.phone}`} onClick={cerrar}><Icono n="celular" size={17} /> Llamar al cliente</a>}
                          {p.status === 'RECIBIDO' && (
                            <button disabled={ocupado} onClick={() => { cerrar(); hacer(p, () => pedidos.cambiarEstado(p.id, 'EN_PREPARACION'), `${numPedido(p.id)} a la plancha`); }}><Icono n="fuego" size={17} /> Cocina ya lo empezó</button>
                          )}
                          {puedeCaja && p.type !== 'mesa' && !p.paid && (
                            <button onClick={() => { cerrar(); setCobrar({ p, entregar: p.status === 'EN_CAMINO' }); }}><Icono n="billete" size={17} /> Ya pagó: confirmar pago</button>
                          )}
                          {puedeCaja && p.type !== 'mesa' && (
                            <>
                              <hr />
                              <span className="muted chico" style={{ padding: '4px 12px', display: 'block' }}>Cambiar forma de pago</span>
                              {METODOS.map((m: MetodoPago) => (
                                <button key={m} disabled={ocupado} onClick={() => { cerrar(); if (m !== p.paymentMethod) hacer(p, () => pedidos.cambiarPago(p.id, m), `Pago cambiado a ${PAGO[m]}`); }}>
                                  <Icono n={m === p.paymentMethod ? 'check' : 'tarjeta'} size={17} /> {PAGO[m]}
                                </button>
                              ))}
                            </>
                          )}
                          {puedeCaja && ['RECIBIDO', 'EN_PREPARACION', 'LISTO'].includes(p.status) && (
                            <><hr /><button className="peligro" onClick={() => { cerrar(); cancelar(p); }}><Icono n="cerrar" size={17} /> Cancelar pedido</button></>
                          )}
                        </>
                      )}
                    </MenuMas>
                  </div>
                </PedidoCard>
                ))}</GrupoMesa>
              ))}
            </div>
          </section>
        );
      })}

      {cobrar && (
        <Cobrar pedido={cobrar.p} entregar={cobrar.entregar} cerrar={() => setCobrar(null)}
          listo={(n) => { reemplazar(n); setCobrar(null); avisar(n.status === 'ENTREGADO' ? `${numPedido(n.id)} cobrado y entregado` : `Pago de ${numPedido(n.id)} confirmado`); }} />
      )}
      {despachar && <Despachar pedido={despachar} cerrar={() => setDespachar(null)} listo={(n) => { reemplazar(n); setDespachar(null); avisar(`${numPedido(n.id)} salió con ${n.courier?.name ?? 'el repartidor'}${n.status === 'ENTREGADO' ? '. Pedido finalizado' : ''}`); }} />}
    </>
  );
}

/** Caja confirma que recibió el dinero (o vio la transferencia). Sin esto, recoger y domicilio no se entregan. */
function Cobrar({ pedido, entregar, cerrar, listo }: { pedido: Pedido; entregar: boolean; cerrar: () => void; listo: (p: Pedido) => void }) {
  const { negocio } = useNegocio();
  const medios = negocio?.paymentMethods?.length ? negocio.paymentMethods : METODOS;
  const [pago, setPago] = useState<MetodoPago>(medios.includes(pedido.paymentMethod) ? pedido.paymentMethod : medios[0]);
  const [recibido, setRecibido] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();
  const conCuanto = Number(recibido || 0);
  const vueltas = conCuanto - pedido.total;

  return (
    <Hoja titulo={entregar ? `Cobrar y entregar ${numPedido(pedido.id)}` : `Confirmar pago de ${numPedido(pedido.id)}`} icono="billete" tono="ok" cerrar={cerrar}
      sub={<>{pedido.customerName} · {pedido.type === 'domicilio' ? 'Domicilio' : 'Para recoger'}</>}
      pie={<button className="btn btn-primario btn-grande" style={{ flex: 1 }} disabled={ocupado || (pago === 'EFECTIVO' && conCuanto > 0 && vueltas < 0)}
        onClick={() => ejecutar(async () => {
          let n = await pedidos.confirmarPago(pedido.id, pago);
          if (entregar) n = await pedidos.cambiarEstado(pedido.id, 'ENTREGADO');
          listo(n);
        }, setError)}>
        <Icono n="check" size={18} /> {entregar ? 'Pagó: entregar' : 'Confirmar pago'} · {dinero(pedido.total)}
      </button>}>
      <div className="form">
        <div className="gran-total"><span className="muted">A cobrar</span><strong>{dinero(pedido.total)}</strong></div>
        <div>
          <span className="campo-label">¿Cómo pagó?</span>
          <div className="opciones" style={{ marginTop: 8 }}>
            {medios.map((m) => <Opcion key={m} icono={ICONO_PAGO[m]} titulo={PAGO[m]} desc={m === pedido.paymentMethod ? 'El que eligió el cliente' : undefined} sel={pago === m} onClick={() => setPago(m)} />)}
          </div>
        </div>
        {pago === 'EFECTIVO' && (
          <label className="campo">
            <span className="campo-label">¿Con cuánto paga? (opcional, para calcular las vueltas)</span>
            <CampoDinero valor={recibido} cambiar={setRecibido} placeholder={pedido.total.toLocaleString('es-CO')} />
            {conCuanto > 0 && (
              <span className={`vueltas ${vueltas < 0 ? 'falta' : ''}`}>
                {vueltas < 0 ? <>Faltan <b>{dinero(-vueltas)}</b></> : <>Vueltas: <b>{dinero(vueltas)}</b></>}
              </span>
            )}
          </label>
        )}
        {pago !== 'EFECTIVO' && <Aviso tipo="info"><Icono n="info" size={18} /> Confirma solo cuando veas la transferencia o el pago aprobado.</Aviso>}
        {error && <Aviso>{error}</Aviso>}
      </div>
    </Hoja>
  );
}

const TRANSFERENCIAS: MetodoPago[] = ['NEQUI', 'DAVIPLATA', 'BREB'];

function Despachar({ pedido, cerrar, listo }: { pedido: Pedido; cerrar: () => void; listo: (p: Pedido) => void }) {
  const { negocio } = useNegocio();
  const activas = TRANSFERENCIAS.filter((m) => negocio?.paymentMethods?.includes(m));
  const medios = activas.length ? activas : TRANSFERENCIAS;
  const [q, setQ] = useState('');
  const [celular, setCelular] = useState('');
  // Quién paga: se elige a propósito para que nadie despache sin saber si falta cobrar.
  const [cobro, setCobro] = useState<'cliente' | 'domiciliario' | null>(pedido.paid ? 'cliente' : null);
  const [elegido, setElegido] = useState<MetodoPago>(pedido.paymentMethod);
  const medio = medios.includes(elegido) ? elegido : medios[0];
  const [envio, setEnvio] = useState('');
  // El domiciliario puede pagar antes de salir (pedido finalizado) o al volver (queda por cobrar).
  const [pagaYa, setPagaYa] = useState<boolean | null>(null);
  const todos = negocio?.paymentMethods?.length ? negocio.paymentMethods : METODOS;
  const [medioDom, setMedioDom] = useState<MetodoPago>('EFECTIVO');
  const pagoDom = todos.includes(medioDom) ? medioDom : todos[0];
  const finaliza = cobro === 'cliente' || (cobro === 'domiciliario' && pagaYa === true);
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();
  const sugerencias = useDatos<Repartidor[]>(() => admin.buscarRepartidor(q), 0, [q]);
  const listoParaSalir = !!q.trim() && !!cobro && (cobro === 'cliente' || pagaYa !== null) && !ocupado;
  const salir = () => {
    if (!listoParaSalir || !cobro) return;
    setError(null);
    ejecutar(async () => listo(await pedidos.despachar(pedido.id, {
      courier: q.trim(), phone: celular.trim(), collect: cobro,
      ...(cobro === 'cliente' ? { paymentMethod: medio, deliveryFee: Number(envio || 0) } : pagaYa ? { paymentMethod: pagoDom } : {}),
    })), setError);
  };

  return (
    <Hoja titulo={`Despachar pedido ${numPedido(pedido.id)}`} icono="moto" tono="coral" cerrar={cerrar}
      sub={<><Icono n="pin" size={14} /> {pedido.address}{pedido.neighborhood ? `, ${pedido.neighborhood}` : ''}
        {pedido.location && <> · <a href={enlaceMapa(pedido.location)} target="_blank" rel="noreferrer">Ver en el mapa</a></>}</>}
      pie={<button type="submit" form="despachar" className="btn btn-primario btn-grande" disabled={!listoParaSalir}><Icono n="moto" size={18} /> {finaliza ? 'Despachar y finalizar' : 'Despachar'}</button>}>
      <form id="despachar" className="form" onSubmit={(e) => { e.preventDefault(); salir(); }}>
        <div className="fila">
          <Campo label="Nombre o código del domiciliario"><input autoFocus required value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} autoComplete="off" /></Campo>
          <Campo label="Celular (opcional)"><input value={celular} onChange={(e) => setCelular(e.target.value)} maxLength={20} inputMode="tel" placeholder="300 123 4567" autoComplete="off" /></Campo>
        </div>
        {!!sugerencias.datos?.length && (
          <div className="pila" style={{ gap: 8 }}>
            <span className="campo-label">O toca uno registrado</span>
            {sugerencias.datos.map((r, i) => (
              <button key={r.id} type="button" className="repartidor" style={{ animationDelay: `${i * 40}ms` }} onClick={() => { setQ(r.code); setCelular(r.phone); }}>
                <span className="avatar">{r.name.slice(0, 1).toUpperCase()}</span>
                <span style={{ flex: 1 }}><strong>{r.name}</strong><br /><span className="muted chico">{r.code} · {r.phone}</span></span>
                {r.code === q ? <Icono n="check" size={18} /> : <Icono n="chevron" size={18} />}
              </button>
            ))}
          </div>
        )}
        <div>
          <span className="campo-label">¿Quién paga el pedido?</span>
          <Desplegable titulo="Cliente ya pagó" abierto={cobro === 'cliente'} abrir={() => setCobro('cliente')}>
            {pedido.paid ? <p className="muted chico">Caja ya confirmó este pago ({PAGO[pedido.paymentMethod]}).</p> : (
              <div className="campo">
                <span className="campo-label">Pago por transferencia</span>
                <div className="chips" style={{ marginBottom: 0 }}>
                  {medios.map((m) => <button key={m} type="button" aria-pressed={medio === m} className={medio === m ? 'sel' : ''} onClick={() => setElegido(m)}>{PAGO[m]}</button>)}
                </div>
              </div>
            )}
            <div className="linea"><span className="muted">Total de los productos</span><strong>{dinero(pedido.total)}</strong></div>
            <Campo label="Valor del domicilio"><CampoDinero valor={envio} cambiar={setEnvio} /></Campo>
            <div className="linea cobro-total"><span>Total que pagó el cliente</span><strong>{dinero(pedido.total + Number(envio || 0))}</strong></div>
          </Desplegable>
          {!pedido.paid && (
            <Desplegable titulo="Cobrar al domiciliario" abierto={cobro === 'domiciliario'} abrir={() => setCobro('domiciliario')}>
              <div className="linea cobro-total"><span>Cobrar total sin domicilio</span><strong>{dinero(pedido.total)}</strong></div>
              <div className="campo">
                <span className="campo-label">¿El domiciliario ya pagó?</span>
                <div className="chips" style={{ marginBottom: 0 }}>
                  <button type="button" aria-pressed={pagaYa === true} className={pagaYa === true ? 'sel' : ''} onClick={() => setPagaYa(true)}>Sí, ya pagó</button>
                  <button type="button" aria-pressed={pagaYa === false} className={pagaYa === false ? 'sel' : ''} onClick={() => setPagaYa(false)}>Paga al volver</button>
                </div>
              </div>
              {pagaYa && (
                <div className="campo">
                  <span className="campo-label">¿Cómo pagó?</span>
                  <div className="chips" style={{ marginBottom: 0 }}>
                    {todos.map((m) => <button key={m} type="button" aria-pressed={pagoDom === m} className={pagoDom === m ? 'sel' : ''} onClick={() => setMedioDom(m)}>{PAGO[m]}</button>)}
                  </div>
                </div>
              )}
              {pagaYa === false && <p className="muted chico">Sigue en «En camino» por cobrar. Cuando entregue el dinero, toca «Cobrar y entregar».</p>}
            </Desplegable>
          )}
        </div>
        {finaliza && <p className="muted chico">Al despachar, el pedido queda finalizado, suma en caja y pasa al Historial.</p>}
        {error && <Aviso>{error}</Aviso>}
      </form>
    </Hoja>
  );
}

/** Opción que se elige y se despliega hacia abajo, con el mismo movimiento que la propina. */
function Desplegable({ titulo, abierto, abrir, children }: { titulo: string; abierto: boolean; abrir: () => void; children: ReactNode }) {
  return (
    <div className={`propina cobro ${abierto ? 'abierta' : ''}`}>
      <button type="button" className="propina-actual" aria-expanded={abierto} onClick={abrir}>
        <strong>{titulo}</strong><span>{abierto && <Icono n="check" size={18} />}</span><Icono n="abajo" size={16} />
      </button>
      <div className="propina-pliegue" inert={!abierto}>
        <div className="propina-lista"><div className="cobro-cuerpo">{children}</div></div>
      </div>
    </div>
  );
}
