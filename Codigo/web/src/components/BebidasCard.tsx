import type { ReactNode } from 'react';
import type { Pedido } from '../api/types';
import { dondeEs, hace, minutosDesde, numPedido } from '../lib/format';
import Frases from './Frases';
import Icono from './Icono';

/** Pedido que solo lleva bebidas, en pequeño: en cocina pesa menos que un plato, pero no se pierde. */
export default function BebidasCard({ p, agregado, children }: { p: Pedido; agregado?: boolean; children?: ReactNode }) {
  return (
    <article className={`pedido pedido-bebidas ${agregado && !p.servedAt ? 'agregado' : ''}`}>
      <div className="bebidas-cabeza">
        <Icono n="bebida" size={16} />
        <strong className={`donde-${p.type}`}>{dondeEs(p)}</strong>
        <span className="muted">Pedido {numPedido(p.id)} · {hace(minutosDesde(p.createdAt))}{p.servedAt && ' · servido'}</span>
        {p.paid && <span className="sello-pago pagado"><Icono n="check" size={11} /> Ya está pago</span>}
        {agregado && <span className="sello-agregado"><Icono n="mas" size={11} /> Agregado</span>}
      </div>
      <div className="bebidas-fila">
        <ul className="bebidas-lista">
          {p.items.map((it, i) => <li key={i}><b>{it.quantity}×</b> {it.name}<Frases c={it.custom} /></li>)}
        </ul>
        {children}
      </div>
      {p.note && <div className="muted bebidas-nota">{p.note}</div>}
    </article>
  );
}
