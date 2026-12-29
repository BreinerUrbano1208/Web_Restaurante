import type { Eleccion, GrupoOpciones, Personalizacion, Producto } from '../api/types';
import { ingredientes } from './tienda';

// Personalización de productos: quitar ingredientes, elegir sabor, sumar adiciones.
// El servidor revisa todo de nuevo y pone el precio final; aquí solo se arma lo que eligió el cliente.

/** Lo que se le puede quitar al producto. */
export function quitablesDe(p: Producto): string[] {
  if (p.options && Array.isArray(p.options.removable)) return p.options.removable;
  // La lista automática sale de la descripción, pero no aplica a bebidas ni a textos tipo "Sabores: lima, mora"
  // (ahí no son ingredientes que se quitan). El admin puede definir la lista a mano en Personalización.
  if (/bebida/i.test(p.category) || (p.description ?? '').includes(':')) return [];
  const ing = ingredientes(p);
  return ing.length > 1 ? ing : [];
}

export const gruposDe = (p: Producto): GrupoOpciones[] => p.options?.groups ?? [];

/** Hay que elegir algo (ej. el sabor) antes de agregarlo. */
export const exigeEleccion = (p: Producto) => gruposDe(p).some((g) => g.min > 0);

/** El producto tiene algo que elegir o quitar. */
export const esPersonalizable = (p: Producto) =>
  gruposDe(p).length > 0 || quitablesDe(p).length > 0;

export const vacia = (c?: Personalizacion | null) =>
  !c || (!c.remove.length && !c.choices.length && !c.note);

/** Largo máximo de las observaciones de un producto (igual que en el servidor). */
export const MAX_NOTA = 140;

/** Pesos que suma la personalización a cada unidad. */
export const extraDe = (c?: Personalizacion | null) =>
  (c?.choices ?? []).reduce((s, x) => s + x.price, 0);

/** Grupo con el que se guardan las adiciones del menú puestas a un plato (igual que en el servidor). Repetida = doble. */
export const ADICION = 'Adición';
export const MAX_ADICIONES = 20;

export const adicionesDe = (c?: Personalizacion | null) =>
  (c?.choices ?? []).filter((x) => x.group === ADICION);

/** La misma personalización, con estas adiciones en vez de las que tenía. */
export function conAdiciones(
  c: Personalizacion | null | undefined,
  adiciones: Eleccion[],
): Personalizacion | null {
  const r: Personalizacion = {
    remove: c?.remove ?? [],
    choices: [
      ...(c?.choices ?? []).filter((x) => x.group !== ADICION),
      ...[...adiciones].sort((a, b) => a.option.localeCompare(b.option, 'es')),
    ],
    ...(c?.note ? { note: c.note } : {}),
  };
  return vacia(r) ? null : r;
}

/** Pone a cada unidad de una línea por enviar sus adiciones: las que quedan distintas se separan y las iguales se juntan. */
export function repartirAdiciones<
  L extends { p: Producto; n: number; extra: Personalizacion | null },
>(lineas: L[], i: number, unidades: Eleccion[][]): L[] {
  const l = lineas[i];
  if (!l) return lineas;
  const r: L[] = [];

  const meter = (x: L) => {
    const k = claveDe(x.p.id, x.extra);
    const j = r.findIndex((y) => claveDe(y.p.id, y.extra) === k);

    if (j < 0) r.push(x);
    else r[j] = { ...r[j], n: r[j].n + x.n };
  };

  lineas.forEach((x, j) => {
    if (j !== i) meter(x);
    else unidades.forEach((a) => meter({ ...l, n: 1, extra: conAdiciones(l.extra, a) }));
  });
  return r;
}

/** Clave para juntar líneas iguales del carrito. */
export const claveDe = (id: number, c?: Personalizacion | null) =>
  vacia(c)
    ? String(id)
    : `${id}|${[...c!.remove].sort().join(',')}|${c!.choices.map((x) => `${x.group}:${x.option}`).join(',')}|${(c!.note ?? '').toLowerCase()}`;

/** Frases cortas para mostrar: "Sin cebolla", "Sabor: BBQ", "+ Tocineta". */
export function frasesDe(
  c?: Personalizacion | null,
): { texto: string; tipo: 'quitar' | 'elegir' | 'sumar' | 'nota' }[] {
  if (vacia(c)) return [];

  return [
    ...c!.choices
      .filter((x) => x.group !== ADICION)
      .map((x) =>
        x.price > 0
          ? { texto: `+ ${x.option}`, tipo: 'sumar' as const }
          : { texto: `${x.group}: ${x.option}`, tipo: 'elegir' as const },
      ),
    ...[...new Set(adicionesDe(c).map((x) => x.option))].map((o) => {
      const n = adicionesDe(c).filter((x) => x.option === o).length;
      return { texto: `+ ${o}${n > 1 ? ` ×${n}` : ''}`, tipo: 'sumar' as const };
    }),
    ...c!.remove.map((x) => ({
      texto: `Sin ${x.charAt(0).toLowerCase()}${x.slice(1)}`,
      tipo: 'quitar' as const,
    })),
    ...(c!.note ? [{ texto: `Nota: ${c!.note}`, tipo: 'nota' as const }] : []),
  ];
}

/** Revisa los grupos: devuelve qué falta elegir (o null si está completo). */
export function faltaElegir(p: Producto, c: Personalizacion): string | null {
  for (const g of gruposDe(p)) {
    const n = c.choices.filter((x) => x.group === g.name).length;

    if (n < g.min)
      return g.min === 1
        ? `Elige ${g.name.toLowerCase()}`
        : `Elige ${g.min} en ${g.name.toLowerCase()}`;
  }

  return null;
}

/** Texto de la regla de un grupo: "Obligatorio · elige 1", "Opcional · hasta 3". */
export function reglaDe(g: GrupoOpciones) {
  if (g.min > 0)
    return g.max === g.min
      ? `Obligatorio · elige ${g.min}`
      : `Obligatorio · de ${g.min} a ${g.max}`;

  return g.max === 1 ? 'Opcional · elige 1' : `Opcional · hasta ${g.max}`;
}

/** Ordena las elecciones como están en el producto (para que líneas iguales se junten). */
export function ordenar(p: Producto, c: Personalizacion): Personalizacion {
  const grupos = gruposDe(p);

  const pos = (g: string, o: string) => {
    const gi = grupos.findIndex((x) => x.name === g);
    return gi * 100 + (grupos[gi]?.options.findIndex((x) => x.name === o) ?? 0);
  };

  return {
    remove: [...c.remove].sort(),
    choices: [...c.choices].sort((a, b) => pos(a.group, a.option) - pos(b.group, b.option)),
    ...(c.note?.trim() ? { note: c.note.replace(/\s+/g, ' ').trim().slice(0, MAX_NOTA) } : {}),
  };
}
