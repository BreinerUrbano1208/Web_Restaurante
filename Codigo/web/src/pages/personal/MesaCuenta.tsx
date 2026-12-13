import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { publico, salon } from '../../api/endpoints';
import type { MetodoPago, Personalizacion, Producto } from '../../api/types';
import { avisar } from '../../components/Avisos';
import Icono, { type NombreIcono } from '../../components/Icono';
import ElegirOpciones from '../../components/ElegirOpciones';
import Frases from '../../components/Frases';
import PedidoCard from '../../components/PedidoCard';
import { Aviso, Contador, Hoja, Miniatura, Opcion, Vacio } from '../../components/ui';
import { categoria, ordenCategorias } from '../../lib/categoria';
import { dinero, hora, METODOS, PAGO } from '../../lib/format';
import { useAccion, useDatos } from '../../lib/hooks';
import { claveDe, esPersonalizable, exigeEleccion, extraDe } from '../../lib/personalizar';
import { useNegocio } from '../../state/negocio';

interface LineaMesa { p: Producto; n: number; extra: Personalizacion | null }

const ICONO_PAGO: Record<MetodoPago, NombreIcono> = { EFECTIVO: 'billete', TARJETA: 'tarjeta', NEQUI: 'celular', DAVIPLATA: 'celular', BREB: 'celular' };

// Cuenta de una mesa (TablesScreens.kt): ver pedidos, cargar productos y cobrar.
export default function MesaCuenta() {
  const n = Number(useParams().numero);
  const { datos: cuenta, error, cargando, recargar } = useDatos(() => salon.cuenta(n), 8000, [n]);
  const [agregar, setAgregar] = useState(false);
  const [facturar, setFacturar] = useState(false);

  if (error && !cuenta) return <Aviso>{error}</Aviso>;
  if (cargando || !cuenta) return <div className="esqueleto" style={{ height: 300 }} />;

  const datos = [cuenta.zone, cuenta.capacity && `${cuenta.capacity} personas`, cuenta.waiter && `Mesero: ${cuenta.waiter}`,
    cuenta.openedAt && `Abierta desde ${hora(cuenta.openedAt)}`].filter(Boolean).join(' · ');

  return (
    <>
      <Link to="/salon" className="btn btn-texto" style={{ marginBottom: 8, paddingLeft: 0 }}><Icono n="atras" size={18} /> Salón</Link>
      <div className="saludo">
        <div>
          <span className={`punto ${cuenta.orders.length ? 'cerrado' : 'abierto'}`}>{cuenta.orders.length ? 'Ocupada' : 'Libre'}</span>
          <h1 style={{ marginTop: 8 }}>Mesa {n}</h1>
          {datos && <p className="muted">{datos}</p>}
        </div>
        <div className="encabezado-acciones">
          <button className="btn btn-suave btn-grande" onClick={() => setAgregar(true)}><Icono n="mas" size={18} /> Agregar productos</button>
          <button className="btn btn-primario btn-grande" disabled={!cuenta.orders.length} onClick={() => setFacturar(true)}><Icono n="cuenta" size={18} /> Cobrar {dinero(cuenta.total)}</button>
        </div>
      </div>

      <div className="grid-2">
        <div>
          {cuenta.orders.length === 0 ? (
            <Vacio icono="mesa"><strong>La mesa no tiene pedidos</strong><button className="btn btn-primario" onClick={() => setAgregar(true)}>Tomar el pedido</button></Vacio>
          ) : (
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
              {cuenta.orders.map((p) => <PedidoCard key={p.id} p={p} mostrarCliente={false} />)}
            </div>
          )}
        </div>
        <aside className="resumen-pedido">
          <div className="mi-pedido-cabeza"><h2>Cuenta</h2><span className="muted chico">{cuenta.orders.length} pedidos</span></div>
          <div className="resumen-filas">
            <div className="linea"><span className="muted">Subtotal</span><span>{dinero(cuenta.subtotal)}</span></div>
            {cuenta.inc > 0 && <div className="linea"><span className="muted">Impuesto al consumo</span><span>{dinero(cuenta.inc)}</span></div>}
            <hr className="separador" />
            <div className="linea"><span className="muted">Total</span><span className="total">{dinero(cuenta.total)}</span></div>
            {cuenta.suggestedTip > 0 && <div className="resumen-dato"><Icono n="info" size={16} />Propina sugerida {cuenta.tipRate}% (voluntaria): {dinero(cuenta.suggestedTip)}</div>}
          </div>
        </aside>
      </div>

      {agregar && <Agregar mesa={n} cerrar={() => setAgregar(false)} listo={() => { setAgregar(false); recargar(); }} />}
      {facturar && (
        <Facturar mesa={n} total={cuenta.total} subtotal={cuenta.subtotal} propina={cuenta.suggestedTip}
          cerrar={() => setFacturar(false)} listo={() => { setFacturar(false); recargar(); }} />
      )}
    </>
  );
}

function Agregar({ mesa, cerrar, listo }: { mesa: number; cerrar: () => void; listo: () => void }) {
  const { datos: productos } = useDatos(publico.productos);
  const [lineas, setLineas] = useState<LineaMesa[]>([]);
  const [eligiendo, setEligiendo] = useState<Producto | null>(null);
  const [nota, setNota] = useState('');
  const [buscar, setBuscar] = useState('');
  const [cat, setCat] = useState('Todo');
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();

  const cats = useMemo(() => ['Todo', ...[...new Set((productos ?? []).map((p) => p.category))].sort(ordenCategorias)], [productos]);
  const visibles = useMemo(() => (productos ?? []).filter((p) =>
    (cat === 'Todo' || p.category === cat) && p.title.toLowerCase().includes(buscar.toLowerCase()))
    .sort((a, b) => ordenCategorias(a.category, b.category)), [productos, buscar, cat]);
  const clave = (l: { p: Producto; extra: Personalizacion | null }) => claveDe(l.p.id, l.extra);
  const sumar = (p: Producto, n: number, extra: Personalizacion | null = null) => setLineas((ls) => {
    const k = claveDe(p.id, extra);
    const i = ls.findIndex((l) => clave(l) === k);
    if (i < 0) return n > 0 ? [...ls, { p, n, extra }] : ls;
    const m = Math.min(99, ls[i].n + n);
    return m <= 0 ? ls.filter((_, j) => j !== i) : ls.map((l, j) => (j === i ? { ...l, n: m } : l));
  });
  const fijar = (k: string, n: number) => setLineas((ls) => (n <= 0 ? ls.filter((l) => clave(l) !== k) : ls.map((l) => (clave(l) === k ? { ...l, n } : l))));
  const deProducto = (id: number) => lineas.filter((l) => l.p.id === id).reduce((s, l) => s + l.n, 0);
  const simple = (p: Producto) => !exigeEleccion(p) && lineas.every((l) => l.p.id !== p.id || !l.extra);
  const items = lineas.map((l) => ({ productId: l.p.id, quantity: l.n, ...(l.extra ? { remove: l.extra.remove, choices: l.extra.choices.map((c) => ({ group: c.group, option: c.option })) } : {}) }));
  const unidades = lineas.reduce((s, l) => s + l.n, 0);
  const total = lineas.reduce((s, l) => s + (l.p.price + extraDe(l.extra)) * l.n, 0);

  return (
    <Hoja titulo={`Pedido para la mesa ${mesa}`} icono="mesa" ancha cerrar={cerrar}
      pie={<>
        <span className="muted" style={{ marginRight: 'auto', alignSelf: 'center' }}>{unidades ? `${unidades} productos` : 'Elige productos'}</span>
        <button className="btn btn-primario btn-grande" disabled={ocupado || !items.length}
          onClick={() => ejecutar(async () => { await salon.pedirEnMesa(mesa, items, nota); avisar(`Pedido enviado a cocina para la mesa ${mesa}`); listo(); }, setError)}>
          <Icono n="fuego" size={18} /> Enviar a cocina · {dinero(total)}
        </button>
      </>}>
      <div className="form">
        <label className="buscador"><Icono n="buscar" size={18} /><input type="search" placeholder="Buscar producto…" value={buscar} onChange={(e) => setBuscar(e.target.value)} autoFocus /></label>
        <div className="chips" style={{ marginBottom: 0 }}>
          {cats.map((c) => <button key={c} className={`${c === cat ? 'sel' : ''} ${c !== 'Todo' ? 'tono-' + categoria(c).tono : ''}`} onClick={() => setCat(c)}>{c}</button>)}
        </div>
        {!productos ? <div className="esqueleto" style={{ height: 200 }} /> : (
          <div className="lista-scroll">
            {visibles.map((p) => (
              <div key={p.id} className="fila-producto">
                <Miniatura src={p.imageUrl} cat={p.category} nombre={p.title} desc={p.description} />
                <div className="info"><strong>{p.title}</strong><span className="muted chico">{dinero(p.price)}</span></div>
                {esPersonalizable(p) && (
                  <button className="btn-icono" onClick={() => setEligiendo(p)} aria-label={`Personalizar ${p.title}`} title="Sabor, adiciones o quitar ingredientes">
                    <Icono n="editar" size={17} />
                  </button>
                )}
                {deProducto(p.id) > 0 && simple(p)
                  ? <Contador valor={deProducto(p.id)} cambiar={(v) => fijar(String(p.id), v)} />
                  : <button className="agregar" onClick={() => (exigeEleccion(p) ? setEligiendo(p) : sumar(p, 1))} aria-label={`Agregar ${p.title}`}>
                    {deProducto(p.id) > 0 ? <b>{deProducto(p.id)}</b> : <Icono n="mas" />}
                  </button>}
              </div>
            ))}
          </div>
        )}
        {lineas.length > 0 && (
          <div className="lleva-mesa">
            <span className="campo-label">Lo que lleva</span>
            {lineas.map((l) => (
              <div key={clave(l)} className="lleva-linea">
                <div className="info"><strong>{l.p.title}</strong><Frases c={l.extra} /></div>
                <Contador valor={l.n} cambiar={(v) => fijar(clave(l), v)} />
              </div>
            ))}
          </div>
        )}
        <label className="campo"><span className="campo-label">Indicaciones para la cocina</span><input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} placeholder="Sin cebolla…" /></label>
        {error && <Aviso>{error}</Aviso>}
      </div>
      {eligiendo && <ElegirOpciones p={eligiendo} cerrar={() => setEligiendo(null)} listo={(extra) => { sumar(eligiendo, 1, extra); setEligiendo(null); }} />}
    </Hoja>
  );
}

function Facturar({ mesa, total, subtotal, propina, cerrar, listo }: {
  mesa: number; total: number; subtotal: number; propina: number; cerrar: () => void; listo: () => void;
}) {
  const { negocio } = useNegocio();
  const medios = negocio?.paymentMethods?.length ? negocio.paymentMethods : METODOS;
  const [pago, setPago] = useState<MetodoPago>(medios[0]);
  const maxTip = Math.floor(subtotal * 0.1);
  const [tip, setTip] = useState(Math.min(maxTip, Math.round(propina)));
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();
  useEffect(() => { if (!medios.includes(pago)) setPago(medios[0]); }, [medios, pago]);
  const opciones = [{ t: 'Sin propina', v: 0 }, { t: '5 %', v: Math.round(subtotal * 0.05) }, { t: '10 %', v: maxTip }];

  return (
    <Hoja titulo={`Cobrar mesa ${mesa}`} icono="cuenta" tono="ok" cerrar={cerrar}
      pie={<button className="btn btn-primario btn-grande" disabled={ocupado}
        onClick={() => ejecutar(async () => {
          const r = await salon.facturar(mesa, pago, tip);
          avisar(`Mesa ${mesa} cobrada: ${dinero(r.total)} en ${PAGO[r.paymentMethod]}. Quedó libre.`);
          listo();
        }, setError)}>
        <Icono n="check" size={18} /> Confirmar pago · {dinero(total + tip)}
      </button>}>
      <div className="form">
        <div>
          <span className="campo-label">¿Cómo paga?</span>
          <div className="opciones" style={{ marginTop: 8 }}>
            {medios.map((m) => <Opcion key={m} icono={ICONO_PAGO[m]} titulo={PAGO[m]} sel={pago === m} onClick={() => setPago(m)} />)}
          </div>
        </div>
        <div>
          <span className="campo-label">Propina voluntaria (la decide el cliente)</span>
          <div className="chips-propina" style={{ marginTop: 8 }}>
            {opciones.map((o) => <button key={o.t} type="button" className={tip === o.v ? 'sel' : ''} onClick={() => setTip(o.v)}>{o.t}<small>{dinero(o.v)}</small></button>)}
          </div>
        </div>
        <div className="gran-total"><span className="muted">A cobrar</span><strong>{dinero(total + tip)}</strong></div>
        {error && <Aviso>{error}</Aviso>}
      </div>
    </Hoja>
  );
}
