import type { ReactNode } from 'react';
import type { Pedido, Persona } from '../../../modelo/api/types';
import { esBebida } from '../../../modelo/reglas/categoria';
import {
  dinero,
  dondeEs,
  hace,
  hora,
  minutosDesde,
  PAGO,
  numPedido,
} from '../../../modelo/reglas/format';
import Frases from './Frases';
import Icono from '../comunes/Icono';
import { EstadoBadge } from '../comunes/ui';

/** Espera en 5 pasos fijos (cada 5 min): verde → ámbar → coral → rojo a los 20+. */
function Espera({ min }: { min: number }) {
  const n = Math.min(5, Math.floor(min / 5) + 1);

  return (
    <span className="espera" data-n={n} title={`${min} min de espera`} aria-hidden>
      <i />
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

const ESTADO_MESA: Record<string, string> = {
  RECIBIDO: 'Sin empezar',
  EN_PREPARACION: 'En la plancha',
  LISTO: 'Listo',
};

const CARGO: Record<string, string> = {
  admin: 'admin',
  cajero: 'caja',
  mesero: 'mesero',
  cocina: 'cocina',
};

const quien = (p: Persona) =>
  `${p.name}${CARGO[p.role] && p.name.toLowerCase() !== CARGO[p.role] ? ` (${CARGO[p.role]})` : ''}`;

/** Mapa del domicilio: abre Google Maps (lo usan los repartidores). */
export const enlaceMapa = (l: { lat: number; lng: number }) =>
  `https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}`;

// Tarjeta de pedido para cocina, caja y administrador (como OrdersScreen.kt).
export default function PedidoCard({
  p,
  children,
  mostrarCliente = true,
  mostrarPrecio = true,
  agregado = false,
  otros = [],
  bebidasChicas = false,
}: {
  p: Pedido;
  children?: ReactNode;
  mostrarCliente?: boolean;
  mostrarPrecio?: boolean;
  /** La mesa ya tenía pedido: se resalta para que no se pierda. */
  agregado?: boolean;
  /** Lo demás que tiene abierto la mesa (se muestra lo que va en otro estado). */
  otros?: Pedido[];
  /** Cocina: primero los platos y, debajo, las bebidas en pequeño. */
  bebidasChicas?: boolean;
}) {
  const min = minutosDesde(p.createdAt);
  const activo = ['RECIBIDO', 'EN_PREPARACION'].includes(p.status);
  const tarde = min >= 20 && activo;
  const aparte = otros.filter((o) => o.status !== p.status || !!o.servedAt !== !!p.servedAt);
  const bebidas = bebidasChicas ? p.items.filter((it) => esBebida(it.category)) : [];
  const platos = bebidas.length ? p.items.filter((it) => !bebidas.includes(it)) : p.items;

  return (
    <article
      className={`pedido ${tarde ? 'urgente' : ''} ${agregado && !p.servedAt ? 'agregado' : ''}`}
    >
      {agregado && (
        <span className="sello-agregado">
          <Icono n="mas" size={14} /> Agregado a la mesa {p.tableNumber}
        </span>
      )}
      <div className="pedido-cabeza">
        <div className="pedido-titulo">
          <strong className={`pedido-donde donde-${p.type}`}>{dondeEs(p)}</strong>
          <span className="pedido-id">Pedido {numPedido(p.id)}</span>
        </div>
        <EstadoBadge estado={p.status} />
      </div>
      {mostrarPrecio && p.type !== 'mesa' && p.status !== 'CANCELADO' && (
        <span className={`sello-pago ${p.paid ? 'pagado' : 'por-cobrar'}`}>
          <Icono n={p.paid ? 'check' : 'billete'} size={13} />{' '}
          {p.paid
            ? 'Pago confirmado'
            : p.status === 'EN_CAMINO'
              ? 'Cobrar al domiciliario'
              : 'Por cobrar'}
        </span>
      )}
      {/* Cocina no ve precios, pero sí que el pedido ya está pago. */}
      {!mostrarPrecio && p.paid && (
        <span className="sello-pago pagado">
          <Icono n="check" size={13} /> Ya está pago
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
          <strong>{p.customerName}</strong>
          {p.phone && (
            <>
              {' '}
              · <a href={`tel:${p.phone}`}>{p.phone}</a>
            </>
          )}
          {p.type === 'domicilio' && p.address && (
            <div className="muted">
              {p.address}
              {p.neighborhood ? `, ${p.neighborhood}` : ''}
            </div>
          )}
          {p.location && (
            <a
              className="enlace-mapa"
              href={enlaceMapa(p.location)}
              target="_blank"
              rel="noreferrer"
            >
              <Icono n="pin" size={14} /> Ver en el mapa
            </a>
          )}
        </div>
      )}
      <ul className="items">
        {platos.map((it, i) => (
          <li key={i}>
            <span className="cant">{it.quantity}×</span>
            <span>
              {it.name}
              <Frases c={it.custom} grande />
            </span>
          </li>
        ))}
      </ul>
      {bebidas.length > 0 && (
        <div className="bebidas-junto">
          <Icono n="bebida" size={15} />
          <ul className="bebidas-lista">
            {bebidas.map((it, i) => (
              <li key={i}>
                <b>{it.quantity}×</b> {it.name}
                <Frases c={it.custom} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {aparte.length > 0 && (
        <div className="tambien-mesa">
          <span>La mesa {p.tableNumber} también tiene:</span>
          {aparte.map((o) => (
            <div key={o.id}>
              <b>{o.servedAt ? 'Ya servido' : (ESTADO_MESA[o.status] ?? o.status)}</b> ·{' '}
              {o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}{' '}
              <small>{numPedido(o.id)}</small>
            </div>
          ))}
        </div>
      )}
      {p.note && (
        <div className="nota">
          <Icono n="nota" size={16} /> {p.note}
        </div>
      )}
      {p.courier && (
        <div className="pedido-meta">
          <Icono n="moto" size={16} /> {p.courier.name}
          {p.courier.code && ` (${p.courier.code})`}
          {p.courier.phone && (
            <>
              {' '}
              · <a href={`tel:${p.courier.phone}`}>{p.courier.phone}</a>
            </>
          )}
        </div>
      )}
      {(p.takenBy || p.waiter || p.paidBy) && (
        <div className="quienes">
          {p.takenBy && (
            <span>
              <Icono n="nota" size={14} /> Tomó: <b>{quien(p.takenBy)}</b>
            </span>
          )}
          {p.waiter && (!p.takenBy || p.takenBy.name !== p.waiter) && (
            <span>
              <Icono n="mesa" size={14} /> Mesero: <b>{p.waiter}</b>
            </span>
          )}
          {p.paidBy && (
            <span>
              <Icono n="billete" size={14} /> Cobró: <b>{quien(p.paidBy)}</b>
            </span>
          )}
        </div>
      )}
      {mostrarPrecio && !!p.deliveryFee && (
        <div className="linea chico">
          <span className="muted">Domicilio pagado</span>
          <span>{dinero(p.deliveryFee)}</span>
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
