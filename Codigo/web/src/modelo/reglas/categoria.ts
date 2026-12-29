import type { NombreIcono } from '../../vista/componentes/comunes/Icono';

// Cada categoría tiene su tono pastel (tono-0 … tono-7 en index.css) y su icono.
// Se usa igual en el menú, el carrito, la cocina y el admin para que se reconozca de un vistazo.
const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const REGLAS: [RegExp, number, NombreIcono][] = [
  [/hambur/, 0, 'hamburguesa'],
  [/perro/, 1, 'perro'],
  [/salchi|papa/, 2, 'papas'],
  [/ala/, 3, 'alas'],
  [/sandw|sandu/, 4, 'sandwich'],
  [/bebid|jugo|gaseos/, 5, 'bebida'],
  [/plancha|parrill|asad/, 6, 'plancha'],
  [/adici|extra/, 7, 'adicion'],
];

export function categoria(nombre: string | null | undefined): { tono: number; icono: NombreIcono } {
  const t = sinTildes(nombre ?? '');
  for (const [re, tono, icono] of REGLAS) if (re.test(t)) return { tono, icono };
  let h = 0;
  for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { tono: h % 8, icono: 'estrella' };
}

/** Cualquier bebida (jugos, gaseosas, cervezas…): en cocina se muestra en pequeño. */
export const esBebida = (cat: string | null | undefined) => categoria(cat).icono === 'bebida';

/** Orden del menú: todo igual que llega, excepto las adiciones (y extras), que van al final. */
export function ordenCategorias(a: string, b: string) {
  const fin = (n: string) => (/adici|extra/.test(sinTildes(n)) ? 1 : 0);
  return fin(a) - fin(b);
}
