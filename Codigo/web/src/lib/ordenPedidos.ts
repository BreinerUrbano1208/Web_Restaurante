import type { Pedido } from '../api/types';

/**
 * Orden de los pedidos LISTOS: arriba el que acaba de salir de la plancha, abajo los que salieron antes.
 * Los que ya se sirvieron en la mesa van al final, porque ya no hay que llevarlos.
 * updatedAt es la hora del último cambio: en un pedido listo, cuando cocina lo marcó.
 */
export const porSalida = (a: Pedido, b: Pedido) =>
  Number(!!a.servedAt) - Number(!!b.servedAt) || b.updatedAt - a.updatedAt || b.id - a.id;
