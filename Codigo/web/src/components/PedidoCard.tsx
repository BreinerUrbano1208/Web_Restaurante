import type { ReactNode } from 'react';
import type { Pedido, Persona } from '../api/types';
import { dinero, dondeEs, hace, hora, minutosDesde, PAGO } from '../lib/format';
import Frases from './Frases';
import Icono from './Icono';
import { EstadoBadge } from './ui';

/** Espera en 5 pasos fijos (cada 5 min): verde → ámbar → coral → rojo a los 20+. */
function Espera({ min }: { min: number }) {
  const n = Math.min(5, Math.floor(min / 5) + 1);
  return <span className="espera" data-n={n} title={`${min} min de espera`} aria-hidden><i /><i /><i /><i /><i /></span>;
}

const CARGO: Record<string, string> = { admin: 'admin', cajero: 'caja', mesero: 'mesero', cocina: 'cocina' };
const quien = (p: Persona) => `${p.name}${CARGO[p.role] && p.name.toLowerCase() !== CARGO[p.role] ? ` (${CARGO[p.role]})` : ''}`;

/** Mapa del domicilio: abre Google Maps (lo usan los repartidores). */
export const enlaceMapa = (l: { lat: number; lng: number }) => `https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}`;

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
      {mostrarPrecio && p.type !== 'mesa' && p.status !== 'CANCELADO' && (
        <span className={`sello-pago ${p.paid ? 'pagado' : 'por-cobrar'}`}>
          <Icono n={p.paid ? 'check' : 'billete'} size={13} /> {p.paid ? 'Pago confirmado' : 'Por cobrar'}
        </span>
      )}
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
          {p.location && <a className="enlace-mapa" href={enlaceMapa(p.location)} target="_blank" rel="noreferrer"><Icono n="pin" size={14} /> Ver en el mapa</a>}
        </div>
      )}
      <ul className="items">
        {p.items.map((it, i) => (
          <li key={i}><span className="cant">{it.quantity}×</span><span>{it.name}<Frases c={it.custom} grande /></span></li>
        ))}
      </ul>
      {p.note && <div className="nota"><Icono n="nota" size={16} /> {p.note}</div>}
      {p.courier && <div className="pedido-meta"><Icono n="moto" size={16} /> {p.courier.name} ({p.courier.code})</div>}
      {(p.takenBy || p.waiter || p.paidBy) && (
        <div className="quienes">
          {p.takenBy && <span><Icono n="nota" size={14} /> Tomó: <b>{quien(p.takenBy)}</b></span>}
          {p.waiter && (!p.takenBy || p.takenBy.name !== p.waiter) && <span><Icono n="mesa" size={14} /> Mesero: <b>{p.waiter}</b></span>}
          {p.paidBy && <span><Icono n="billete" size={14} /> Cobró: <b>{quien(p.paidBy)}</b></span>}
        </div>
      )}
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
