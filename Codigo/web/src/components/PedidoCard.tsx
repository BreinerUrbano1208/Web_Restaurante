import type { ReactNode } from 'react';
import type { Pedido } from '../api/types';
import { dinero, dondeEs, hace, hora, minutosDesde, PAGO } from '../lib/format';
import Icono from './Icono';
import { EstadoBadge } from './ui';

/** Espera en 5 pasos fijos (cada 5 min): verde → ámbar → coral → rojo a los 20+. */
function Espera({ min }: { min: number }) {
  const n = Math.min(5, Math.floor(min / 5) + 1);
  return <span className="espera" data-n={n} title={`${min} min de espera`} aria-hidden><i /><i /><i /><i /><i /></span>;
}

// Tarjeta de pedido para cocina, caja y administrador (como OrdersScreen.kt).
export default function PedidoCard({ p, children, mostrarCliente = true, mostrarPrecio = true }: {
  p: Pedido; children?: ReactNode; mostrarCliente?: boolean; mostrarPrecio?: boolean;
}) {
  const min = minutosDesde(p.createdAt);
  const activo = ['RECIBIDO', 'EN_PREPARACION'].includes(p.status);
  const tarde = min >= 20 && activo;
  return (
    <article className={`pedido ${tarde ? 'urgente' : ''}`}>
      <div className="pedido-cabeza">
        <span className="pedido-num">#{p.id}</span>
        <span className={`etiqueta tipo-${p.type}`}>{dondeEs(p)}</span>
        <EstadoBadge estado={p.status} />
      </div>
      <div className="pedido-meta">
        <Icono n="reloj" size={15} />
        {hora(p.createdAt)} · <span className={tarde ? 'tarde' : ''}>{hace(min)}</span>
        {activo && <Espera min={min} />}
        {p.servedAt && ' · servido'}
      </div>
      {mostrarCliente && p.type !== 'mesa' && (
        <div className="chico">
          <strong>{p.customerName}</strong>{p.phone && <> · <a href={`tel:${p.phone}`}>{p.phone}</a></>}
          {p.type === 'domicilio' && p.address && <div className="muted">{p.address}{p.neighborhood ? `, ${p.neighborhood}` : ''}</div>}
        </div>
      )}
      <ul className="items">
        {p.items.map((it, i) => (
          <li key={i}><span className="cant">{it.quantity}×</span><span>{it.name}</span></li>
        ))}
      </ul>
      {p.note && <div className="nota"><Icono n="nota" size={16} /> {p.note}</div>}
      {p.courier && <div className="pedido-meta"><Icono n="moto" size={16} /> {p.courier.name} ({p.courier.code})</div>}
      {mostrarPrecio && (
        <div className="linea chico">
          <span className="muted">{PAGO[p.paymentMethod]}</span>
          <strong className="precio">{dinero(p.total)}</strong>
        </div>
      )}
      {children && <div className="acciones">{children}</div>}
    </article>
  );
}
