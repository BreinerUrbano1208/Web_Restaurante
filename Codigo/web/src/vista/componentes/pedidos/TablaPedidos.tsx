import type { Pedido } from '../../../modelo/api/types';
import { dinero, dondeEs, fecha, numPedido, PAGO } from '../../../modelo/reglas/format';
import Frases from './Frases';
import { EstadoBadge } from '../comunes/ui';

/** Pedidos con todo su detalle: productos, opciones, pago y quién atendió. */
export default function TablaPedidos({ lista }: { lista: Pedido[] }) {
  return (
    <div className="tabla-envoltura">
      <table>
        <thead>
          <tr>
            <th>Pedido</th>
            <th>Fecha</th>
            <th>Para quién</th>
            <th>Productos</th>
            <th>Pago</th>
            <th>Atendió</th>
            <th>Estado</th>
            <th className="num">Total</th>
          </tr>
        </thead>
        <tbody>
          {lista.map((p) => (
            <tr key={p.id}>
              <td>{numPedido(p.id)}</td>
              <td>{fecha(p.createdAt)}</td>
              <td>
                <strong>{dondeEs(p)}</strong>
                {/* En las mesas el nombre guardado suele ser "Mesa 1": no se repite. */}
                {p.customerName && p.customerName !== dondeEs(p) && <div>{p.customerName}</div>}
                {p.phone && <div className="muted chico">{p.phone}</div>}
                {p.address && (
                  <div className="muted chico">
                    {p.address}
                    {p.neighborhood ? `, ${p.neighborhood}` : ''}
                  </div>
                )}
              </td>
              <td className="chico">
                {p.items.map((i, k) => (
                  <div key={k}>
                    {i.quantity}× {i.name}{' '}
                    <span className="muted">{dinero(i.price * i.quantity)}</span>
                    <Frases c={i.custom} />
                  </div>
                ))}
                {p.note && <div className="muted">Nota: {p.note}</div>}
              </td>
              <td>{PAGO[p.paymentMethod]}</td>
              <td className="chico">
                {p.takenBy && <div>Tomó: {p.takenBy.name}</div>}
                {p.waiter && p.waiter !== p.takenBy?.name && <div>Mesero: {p.waiter}</div>}
                {p.paidBy && <div>Cobró: {p.paidBy.name}</div>}
                {p.courier && <div>Llevó: {p.courier.name}</div>}
                {!p.takenBy && !p.waiter && !p.paidBy && !p.courier && (
                  <span className="muted">—</span>
                )}
              </td>
              <td>
                <EstadoBadge estado={p.status} />
                {p.cancelReason && <div className="muted chico">{p.cancelReason}</div>}
              </td>
              <td className="num">
                {dinero(p.total)}
                {p.tip > 0 && <div className="muted chico">+ {dinero(p.tip)} propina</div>}
                {!!p.deliveryFee && (
                  <div className="muted chico">+ {dinero(p.deliveryFee)} domicilio</div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
