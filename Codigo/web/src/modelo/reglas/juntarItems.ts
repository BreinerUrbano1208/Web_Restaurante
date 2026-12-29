import type { ItemPedido, Pedido } from '../api/types';
import { claveDe } from './personalizar';

/** Un producto que puede venir de varios pedidos: `it` trae la cantidad sumada y `partes` de dónde sale cada uno. */
export interface ItemJunto {
  clave: string;
  it: ItemPedido;
  partes: { p: Pedido; it: ItemPedido }[];
}

/** Junta los productos iguales (mismo producto, mismos cambios y nota, mismo precio): 1 gaseosa + 1 gaseosa = 2× gaseosa. */
export function juntarItems(
  ps: Pedido[],
  separar: (p: Pedido, it: ItemPedido) => string = () => '',
): ItemJunto[] {
  const porClave = new Map<string, ItemJunto>();

  for (const p of ps)
    for (const it of p.items) {
      const clave = [claveDe(it.productId, it.custom), it.name, it.price, separar(p, it)].join('~');
      const g = porClave.get(clave);

      if (g) {
        g.it = { ...g.it, quantity: g.it.quantity + it.quantity };
        g.partes.push({ p, it });
      } else porClave.set(clave, { clave, it, partes: [{ p, it }] });
    }

  // El mismo producto con otros cambios (filete solo y filete con tocineta) sale uno debajo del otro.
  const todos = [...porClave.values()];
  const ids = [...new Set(todos.map((g) => g.it.productId))];
  return ids.flatMap((id) => todos.filter((g) => g.it.productId === id));
}

/** Lista corta por nombre: «2× Gaseosa, 1× Baby». */
export function resumir(items: { name: string; quantity: number }[]) {
  const n = new Map<string, number>();
  for (const i of items) n.set(i.name, (n.get(i.name) ?? 0) + i.quantity);
  return [...n].map(([name, quantity]) => ({ name, quantity }));
}
