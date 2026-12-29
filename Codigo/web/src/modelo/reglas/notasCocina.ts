import type { Pedido } from '../api/types';
import { adicionesDe } from './personalizar';

// Lo que cambió en un pedido después de que cocina lo vio: observaciones y productos que quitaron.
// Lo ya visto se guarda en este navegador, para que el aviso siga ahí aunque se recargue la página,
// hasta que cocina toque «Visto».
const CLAVE = 'restapp.cocina.notas';
/** Aviso para que vista/componentes/comunes/Sonidos.tsx toque la campana. */
export const NOTA_CAMBIADA = 'restapp:nota-cambiada';

/** Qué cambió: si es una observación, los productos que ya no van («1× Salchipapa») y las adiciones nuevas («Filete + Tocineta»). */
export interface CambioCocina {
  nota: boolean;
  quitados: string[];
  adiciones: string[];
}

interface Visto {
  notas: string[];
  productos: Record<string, number> | null;
  adiciones?: Record<string, number>;
}

/** Las observaciones de un pedido, sin lo que caja anota al cobrar (eso no es para cocina). */
const notasDe = (p: Pedido): string[] =>
  [
    (p.note ?? '').replace(/(^| · )Al cobrar: .*$/s, '').trim(),
    ...p.items.flatMap((it) => (it.custom?.note ? [`${it.name}: ${it.custom.note}`] : [])),
  ]
    .filter(Boolean)
    .sort();

const productosDe = (p: Pedido) => {
  const r: Record<string, number> = {};
  for (const it of p.items) r[it.name] = (r[it.name] ?? 0) + it.quantity;
  return r;
};

const SEP = ' + ';

const adicionesPor = (p: Pedido) => {
  const r: Record<string, number> = {};

  for (const it of p.items)
    for (const a of adicionesDe(it.custom)) {
      const k = it.name + SEP + a.option;
      r[k] = (r[k] ?? 0) + it.quantity;
    }

  return r;
};

/** Texto que cambia cuando cambia algo que a cocina le importa. */
export const huellaDe = (p: Pedido) =>
  JSON.stringify([notasDe(p), productosDe(p), adicionesPor(p)]);

function leer(): Record<string, Visto> {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) || '{}') as Record<string, Visto | string[]>;

    // Antes solo se guardaba la lista de observaciones.
    return Object.fromEntries(
      Object.entries(g).map(([id, v]) => [
        id,
        Array.isArray(v) ? { notas: v, productos: null } : v,
      ]),
    );
  } catch {
    return {};
  }
}

/** Se canceló un pedido de una mesa que tiene otro en cocina: sus productos salen como «Ya no va» en la comanda que queda. */
export function anotarCancelado(cancelado: Pedido, queda: Pedido) {
  const v = leer()[queda.id] ?? {
    notas: notasDe(queda),
    productos: null,
    adiciones: adicionesPor(queda),
  };
  const productos = { ...(v.productos ?? productosDe(queda)) };

  for (const [nombre, n] of Object.entries(productosDe(cancelado)))
    productos[nombre] = (productos[nombre] ?? 0) + n;

  guardar({ ...leer(), [queda.id]: { ...v, productos } });
}

export function marcarVistas(ps: Pedido[]) {
  const todo = leer();

  for (const p of ps)
    todo[p.id] = { notas: notasDe(p), productos: productosDe(p), adiciones: adicionesPor(p) };

  guardar(todo);
}

function guardar(todo: Record<string, Visto>) {
  // Solo los pedidos recientes, para que no crezca sin fin.
  for (const viejo of Object.keys(todo)
    .map(Number)
    .sort((a, b) => b - a)
    .slice(200))
    delete todo[viejo];

  try {
    localStorage.setItem(CLAVE, JSON.stringify(todo));
  } catch {
    /* sin almacenamiento: no se resalta */
  }
}

/** Los pedidos que no están como cocina los vio. La primera vez que aparece un pedido se da por visto. */
export function cambiosDe(ps: Pedido[]): Map<number, CambioCocina> {
  const vistas = leer();
  const nuevos = ps.filter((p) => !vistas[p.id]);
  if (nuevos.length) marcarVistas(nuevos);
  const r = new Map<number, CambioCocina>();

  for (const p of ps) {
    const v = vistas[p.id];
    if (!v) continue;
    const ahora = productosDe(p);

    const quitados = Object.entries(v.productos ?? {}).flatMap(([nombre, n]) =>
      n > (ahora[nombre] ?? 0) ? [`${n - (ahora[nombre] ?? 0)}× ${nombre}`] : [],
    );

    // Adiciones que pusieron o quitaron después. Si quitaron el plato entero, sus adiciones se van con él.
    const con = adicionesPor(p),
      tenia = v.adiciones ?? con;
    const cuantas = (n: number) => (n > 1 ? ` ×${n}` : '');
    const porPlato = new Map<string, string>();

    for (const [k, n] of Object.entries(con)) {
      if (n <= (tenia[k] ?? 0)) continue;
      const plato = k.slice(0, k.lastIndexOf(SEP));

      porPlato.set(
        plato,
        (porPlato.get(plato) ?? plato) + k.slice(plato.length) + cuantas(n - (tenia[k] ?? 0)),
      );
    }

    const adiciones = [...porPlato.values()];

    const sinPlato = new Set(
      Object.entries(v.productos ?? {})
        .filter(([nombre, n]) => n > (ahora[nombre] ?? 0))
        .map(([nombre]) => nombre),
    );

    for (const [k, n] of Object.entries(tenia)) {
      const plato = k.slice(0, k.lastIndexOf(SEP));

      if (n > (con[k] ?? 0) && !sinPlato.has(plato))
        quitados.push(
          `${k.slice(plato.length + SEP.length)}${cuantas(n - (con[k] ?? 0))} en ${plato}`,
        );
    }

    const notas = notasDe(p);

    // Si quitaron un producto que tenía nota, su nota también desaparece: eso no es una observación nueva.
    const nota =
      notas.some((x) => !v.notas.includes(x)) ||
      (!quitados.length && v.notas.some((x) => !notas.includes(x)));
    if (nota || quitados.length || adiciones.length) r.set(p.id, { nota, quitados, adiciones });
  }

  return r;
}
