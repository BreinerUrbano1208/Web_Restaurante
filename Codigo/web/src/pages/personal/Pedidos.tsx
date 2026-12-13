import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { admin, pedidos, publico } from '../../api/endpoints';
import type { Estado, MetodoPago, Pedido, Repartidor, TipoPedido } from '../../api/types';
import { avisar, useConfirmar } from '../../components/Avisos';
import Icono, { type NombreIcono } from '../../components/Icono';
import PedidoCard, { enlaceMapa } from '../../components/PedidoCard';
import { Aviso, CampoDinero, Hoja, Opcion, Vacio } from '../../components/ui';
import { dinero, METODOS, PAGO } from '../../lib/format';
import { useAccion, useAvisoNuevos, useDatos } from '../../lib/hooks';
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
  { estado: 'RECIBIDO', titulo: 'Recién llegados', icono: 'campana', tono: 4 },
  { estado: 'EN_PREPARACION', titulo: 'En cocina', icono: 'fuego', tono: 0 },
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
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [despachar, setDespachar] = useState<Pedido | null>(null);
  const [cobrar, setCobrar] = useState<{ p: Pedido; entregar: boolean } | null>(null);
  useAvisoNuevos(datos?.map((p) => p.id));

  const reemplazar = (n: Pedido) => setDatos((ds) => (ds ?? []).map((x) => (x.id === n.id ? n : x))
    .filter((x) => !['ENTREGADO', 'CANCELADO'].includes(x.status)));

  const lista = (datos ?? []).filter((p) => filtro === 'todos' || p.type === filtro).sort((a, b) => a.createdAt - b.createdAt);

  const hacer = (_p: Pedido, fn: () => Promise<Pedido>, msg: string) => ejecutar(async () => { reemplazar(await fn()); avisar(msg); });

  const cancelar = async (p: Pedido) => {
    const motivo = await confirmar({
      titulo: `¿Cancelar el pedido #${p.id}?`, peligro: true, icono: 'cerrar', boton: 'Sí, cancelar',
      texto: `${p.customerName} · ${dinero(p.total)}. El cliente verá el motivo.`,
      campo: { label: 'Motivo (opcional)', placeholder: 'Se acabó el producto, el cliente no contesta…' },
    });
    if (motivo === false) return;
    hacer(p, () => pedidos.cancelar(p.id, typeof motivo === 'string' ? motivo : ''), `Pedido #${p.id} cancelado`);
  };

  /** El siguiente paso de cada pedido: un solo botón grande. */
  const principal = (p: Pedido) => {
    const b = (texto: string, icono: NombreIcono, fn: () => void, clase = 'btn-primario') =>
      <button className={`btn ${clase}`} style={{ minHeight: 44 }} disabled={ocupado} onClick={fn}><Icono n={icono} size={18} /> {texto}</button>;
    if (p.status === 'RECIBIDO') return b('Mandar a cocina', 'fuego', () => hacer(p, () => pedidos.cambiarEstado(p.id, 'EN_PREPARACION'), `#${p.id} en cocina`), 'btn-suave');
    if (p.status === 'EN_PREPARACION') return b('Marcar listo', 'check', () => hacer(p, () => pedidos.cambiarEstado(p.id, 'LISTO'), `#${p.id} listo`), 'btn-suave');
    if (p.status === 'LISTO' && p.type === 'domicilio' && puedeCaja) return b('Despachar', 'moto', () => setDespachar(p));
    if (p.status === 'LISTO' && p.type === 'mesa' && !p.servedAt) return b('Ya se sirvió', 'mesa', () => hacer(p, () => pedidos.servido(p.id), `Mesa ${p.tableNumber} servida`));
    if ((p.status === 'LISTO' && p.type === 'recoger') || p.status === 'EN_CAMINO') {
      if (p.paid) return b('Entregado', 'check', () => hacer(p, () => pedidos.cambiarEstado(p.id, 'ENTREGADO'), `#${p.id} entregado`));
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
        if (!ps.length) return null;
        return (
          <section key={c.estado} className="carril">
            <h2><span className={`opcion-ico tono-${c.tono}`} style={{ width: 34, height: 34, borderRadius: 11 }}><Icono n={c.icono} size={17} /></span>{c.titulo}<span className="cuenta" style={{ fontSize: '.8rem' }}>{ps.length}</span></h2>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))' }}>
              {ps.map((p) => (
                <PedidoCard key={p.id} p={p}>
                  <div className="pie-pedido" style={{ width: '100%' }}>
                    {principal(p)}
                    <MenuMas>
                      {(cerrar) => (
                        <>
                          {p.type === 'mesa' && <Link to={`/mesa/${p.tableNumber}`} onClick={cerrar}><Icono n="cuenta" size={17} /> Ver cuenta de la mesa {p.tableNumber}</Link>}
                          {p.phone && <a href={`tel:${p.phone}`} onClick={cerrar}><Icono n="celular" size={17} /> Llamar al cliente</a>}
                          {puedeCaja && p.type !== 'mesa' && !p.paid && (
                            <button onClick={() => { cerrar(); setCobrar({ p, entregar: false }); }}><Icono n="billete" size={17} /> Ya pagó: confirmar pago</button>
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
              ))}
            </div>
          </section>
        );
      })}

      {cobrar && (
        <Cobrar pedido={cobrar.p} entregar={cobrar.entregar} cerrar={() => setCobrar(null)}
          listo={(n) => { reemplazar(n); setCobrar(null); avisar(n.status === 'ENTREGADO' ? `#${n.id} cobrado y entregado` : `Pago de #${n.id} confirmado`); }} />
      )}
      {despachar && <Despachar pedido={despachar} cerrar={() => setDespachar(null)} listo={(n) => { reemplazar(n); setDespachar(null); avisar(`#${n.id} salió con ${n.courier?.name ?? 'el repartidor'}`); }} />}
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
    <Hoja titulo={entregar ? `Cobrar y entregar #${pedido.id}` : `Confirmar pago de #${pedido.id}`} icono="billete" tono="ok" cerrar={cerrar}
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

function Despachar({ pedido, cerrar, listo }: { pedido: Pedido; cerrar: () => void; listo: (p: Pedido) => void }) {
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();
  const sugerencias = useDatos<Repartidor[]>(() => admin.buscarRepartidor(q), 0, [q]);
  const salir = (quien: string) => ejecutar(async () => listo(await pedidos.despachar(pedido.id, quien)), setError);

  return (
    <Hoja titulo={`Despachar pedido #${pedido.id}`} icono="moto" tono="coral" cerrar={cerrar}
      sub={<><Icono n="pin" size={14} /> {pedido.address}{pedido.neighborhood ? `, ${pedido.neighborhood}` : ''}
        {pedido.location && <> · <a href={enlaceMapa(pedido.location)} target="_blank" rel="noreferrer">Ver en el mapa</a></>}</>}>
      <div className="form">
        <label className="buscador">
          <Icono n="buscar" size={18} />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="¿Quién lo lleva? Código o nombre" aria-label="Buscar repartidor" />
        </label>
        <div className="pila" style={{ gap: 8 }}>
          {(sugerencias.datos ?? []).map((r, i) => (
            <button key={r.id} className="repartidor" style={{ animationDelay: `${i * 40}ms` }} disabled={ocupado} onClick={() => salir(r.code)}>
              <span className="avatar">{r.name.slice(0, 1).toUpperCase()}</span>
              <span style={{ flex: 1 }}><strong>{r.name}</strong><br /><span className="muted chico">{r.code} · {r.phone}</span></span>
              <Icono n="chevron" size={18} />
            </button>
          ))}
          {sugerencias.datos?.length === 0 && <Vacio icono="moto">No hay repartidores con ese dato. Créalos en Administrador → Repartidores.</Vacio>}
        </div>
        {error && <Aviso>{error}</Aviso>}
      </div>
    </Hoja>
  );
}
