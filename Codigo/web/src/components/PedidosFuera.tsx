import { Link } from 'react-router-dom';
import type { Pedido } from '../api/types';
import { dinero, hace, minutosDesde, numPedido } from '../lib/format';
import Icono from './Icono';
import { EstadoBadge } from './ui';

/** Apartado del salón para los pedidos que no son de mesa: los que hay y el botón para tomar uno nuevo. */
export default function PedidosFuera({ tipo, lista, verPedidos, nuevo }: {
  tipo: 'recoger' | 'domicilio';
  /** undefined = todavía cargando. */
  lista: Pedido[] | undefined;
  /** Caja y administrador cobran y despachan desde Pedidos. */
  verPedidos: boolean; nuevo: () => void;
}) {
  const dom = tipo === 'domicilio';
  const titulo = dom ? 'Domicilios' : 'Para llevar';
  return (
    <section className={`fuera fuera-${tipo}`} aria-label={titulo}>
      <div className="fuera-cabeza">
        <span className="ico"><Icono n={dom ? 'moto' : 'bolsa'} size={20} /></span>
        <h2>{titulo}</h2>
        {!!lista?.length && <span className="cuenta">{lista.length}</span>}
        {verPedidos && !!lista?.length && <Link className="btn btn-texto btn-chico" to={`/pedidos?tipo=${tipo}`}>Cobrar o entregar</Link>}
      </div>
      <button className="btn btn-primario" onClick={nuevo}><Icono n="mas" size={18} /> {dom ? 'Nuevo domicilio' : 'Nuevo pedido para llevar'}</button>
      {!lista ? <div className="esqueleto" style={{ height: 64 }} /> : lista.length === 0 ? (
        <p className="muted chico fuera-vacio">{dom ? 'No hay domicilios activos.' : 'No hay pedidos para llevar activos.'}</p>
      ) : (
        <ul className="fuera-lista">
          {lista.map((p) => (
            <li key={p.id}>
              <div className="linea"><strong>{p.customerName}</strong><EstadoBadge estado={p.status} /></div>
              <span className="muted chico">Pedido {numPedido(p.id)} · {hace(minutosDesde(p.createdAt))}</span>
              {dom && p.address && <span className="chico fuera-dir"><Icono n="pin" size={14} /> {p.address}{p.neighborhood ? `, ${p.neighborhood}` : ''}</span>}
              <span className="chico">{p.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}</span>
              <div className="linea chico"><span className={`sello-pago ${p.paid ? 'pagado' : 'por-cobrar'}`}>{p.paid ? 'Pagado' : 'Por cobrar'}</span><strong>{dinero(p.total)}</strong></div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
