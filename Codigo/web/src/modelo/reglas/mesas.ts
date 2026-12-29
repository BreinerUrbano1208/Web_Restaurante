import type { Pedido } from '../api/types';

// Una mesa puede tener varios pedidos abiertos (cada vez que piden algo más se crea otro).
// Aquí se juntan por mesa para que cocina, caja y salón los vean como uno solo.

/** Los demás pedidos abiertos de la misma mesa. */
export const otrosDeMesa = (p: Pedido, todos: Pedido[]) =>
  p.type === 'mesa' && p.tableNumber != null
    ? todos.filter((x) => x.id !== p.id && x.type === 'mesa' && x.tableNumber === p.tableNumber)
    : [];

/** La mesa ya tenía un pedido abierto cuando llegó este. */
export const esAgregado = (p: Pedido, todos: Pedido[]) =>
  otrosDeMesa(p, todos).some((x) => x.id < p.id);

/** Todo lo que la mesa tiene abierto ya salió de cocina. */
export const mesaCompleta = (p: Pedido, todos: Pedido[]) =>
  p.status === 'LISTO' && otrosDeMesa(p, todos).every((x) => x.status === 'LISTO');

/** Junta los elementos de la misma mesa sin cambiar el orden: el grupo queda donde va el primero. Clave null = va solo. */
export function agrupar<T>(lista: T[], claveDe: (x: T) => string | null): T[][] {
  const grupos: T[][] = [];
  const porClave = new Map<string, T[]>();

  for (const x of lista) {
    const k = claveDe(x);
    const g = k ? porClave.get(k) : undefined;

    if (g) {
      g.push(x);
      continue;
    }

    const nuevo = [x];
    grupos.push(nuevo);
    if (k) porClave.set(k, nuevo);
  }

  return grupos;
}

/** Los ya servidos van en su propio grupo, para que no suban junto a lo que falta por llevar. */
export const agruparPorMesa = (lista: Pedido[]) =>
  agrupar(lista, (p) =>
    p.type === 'mesa' && p.tableNumber != null
      ? `${p.tableNumber}-${p.servedAt ? 's' : 'p'}`
      : null,
  );
