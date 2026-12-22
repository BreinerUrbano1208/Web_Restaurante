import type { Pedido } from '../api/types';

// Observaciones que cambiaron después de que cocina vio el pedido. Lo ya visto se guarda en este navegador,
// para que el aviso siga ahí aunque se recargue la página, hasta que cocina toque «Visto».
const CLAVE = 'restapp.cocina.notas';
/** Aviso para que components/Sonidos.tsx toque la campana. */
export const NOTA_CAMBIADA = 'restapp:nota-cambiada';

/** Las observaciones de un pedido, sin lo que caja anota al cobrar (eso no es para cocina). */
export const notasDe = (p: Pedido): string[] => [
  (p.note ?? '').replace(/(^| · )Al cobrar: .*$/s, '').trim(),
  ...p.items.flatMap((it) => (it.custom?.note ? [`${it.name}: ${it.custom.note}`] : [])),
].filter(Boolean).sort();

const leer = (): Record<string, string[]> => { try { return JSON.parse(localStorage.getItem(CLAVE) || '{}'); } catch { return {}; } };

export function marcarVistas(ps: Pedido[]) {
  const todo = leer();
  for (const p of ps) todo[p.id] = notasDe(p);
  // Solo los pedidos recientes, para que no crezca sin fin.
  for (const viejo of Object.keys(todo).map(Number).sort((a, b) => b - a).slice(200)) delete todo[viejo];
  try { localStorage.setItem(CLAVE, JSON.stringify(todo)); } catch { /* sin almacenamiento: no se resalta */ }
}

/** Los pedidos cuyas observaciones no son las que cocina ya vio. La primera vez que aparece un pedido se da por visto. */
export function conNotaCambiada(ps: Pedido[]): Set<number> {
  const vistas = leer();
  const nuevos = ps.filter((p) => !vistas[p.id]);
  if (nuevos.length) marcarVistas(nuevos);
  return new Set(ps.filter((p) => vistas[p.id] && JSON.stringify(vistas[p.id]) !== JSON.stringify(notasDe(p))).map((p) => p.id));
}
