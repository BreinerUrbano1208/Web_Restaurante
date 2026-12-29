import type { ItemPedido, Jornada, Pedido } from '../api/types';
import { frasesDe } from './personalizar';

/**
 * Las cuentas de una jornada: ventas + propinas + impuesto + base = total.
 * El valor de los domicilios NO suma al total: es del domiciliario, no una venta del restaurante.
 * Se muestra aparte solo para saber cuánto llegó por transferencia y hay que entregarle.
 */
export function cuentasDe(j: Jornada) {
  const ventas = j.total ?? 0;
  const propinas = j.tips ?? 0;
  const impuesto = j.inc ?? 0;
  const domicilios = j.deliveryFees ?? 0;
  const base = j.openingCash ?? 0;
  // Lo que se puede contar en billetes: la base y lo pagado en efectivo, con su propina.
  const ef = (j.byMethod ?? []).find((m) => m.method === 'EFECTIVO');

  return {
    ventas,
    propinas,
    impuesto,
    domicilios,
    base,
    total: ventas + propinas + impuesto + base,
    enEfectivo: base + (ef ? ef.total + (ef.tips ?? 0) + (ef.inc ?? 0) : 0),
  };
}

export interface Vendido {
  nombre: string;
  categoria: string;
  cantidad: number;
  total: number;
  /** Cómo lo pidieron: sabor, adiciones, sin ingredientes u observación, y cuántas veces. */
  formas: { clave: string; cantidad: number; custom: ItemPedido['custom'] }[];
}

/** Suma los productos de los pedidos entregados (los mismos que cuentan como ventas), del más vendido al menos. */
export function productosVendidos(pedidos: Pedido[]): Vendido[] {
  const m = new Map<string, Vendido>();

  for (const it of pedidos.filter((p) => p.status === 'ENTREGADO').flatMap((p) => p.items)) {
    const v = m.get(it.name) ?? {
      nombre: it.name,
      categoria: it.category ?? 'Otros',
      cantidad: 0,
      total: 0,
      formas: [],
    };
    v.cantidad += it.quantity;
    v.total += it.price * it.quantity;

    const clave = frasesDe(it.custom)
      .map((f) => f.texto)
      .join(' · ');
    const forma = v.formas.find((f) => f.clave === clave);

    if (forma) forma.cantidad += it.quantity;
    else v.formas.push({ clave, cantidad: it.quantity, custom: it.custom });

    m.set(it.name, v);
  }

  return [...m.values()].sort((a, b) => b.cantidad - a.cantidad || b.total - a.total);
}
