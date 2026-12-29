import type { Producto } from '../api/types';
import { ordenCategorias } from './categoria';

// Lógica de la "tienda": vitrinas, etiquetas, filtros y orden.
// El servidor no guarda cuántas veces se vende cada producto, así que las vitrinas
// se arman con datos reales del menú: lo más nuevo, lo más cargado, lo de compartir y lo más económico.

export const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const esAdicion = (p: { category: string }) => /adici|extra/.test(sinTildes(p.category));
const esBebida = (p: Producto) => /bebid/.test(sinTildes(p.category));
export const esPlato = (p: Producto) => !esAdicion(p) && !esBebida(p);

/** Cuántos ingredientes trae, según la descripción ("Pan, salsas, queso…"). */
// Ingredientes clave según la descripción: "200gr de filete de pechuga" → "filete de pechuga",
// "Porción de papa" → "papa", "6 alitas bañadas en salsa BBQ" → "alitas". Igual que en el servidor (modelos/opciones.js).
const CANTIDAD =
  /^(?:\d+(?:[.,]\d+)?\s*(?:kg|gr?s?|gramos?|ml|lb|libras?|oz|onzas?|und|unds?|unidades?|uds?|porci[oó]n(?:es)?|piezas?|x)?\.?\s*(?:de\s+)?|(?:porci[oó]n(?:es)?|media|medio|doble|triple|extra|un|una|unos|unas|dos|tres|entre)\s+(?:de\s+)?)/i;

const CORTE = /\s+(?:a la|al|a lo|en|con|ba[ñn]ad[oa]s?|o|entre|tipo|estilo|para)\s+.*$/i;

const GENERICOS = new Set([
  'proteína',
  'proteina',
  'proteínas',
  'porción',
  'porcion',
  'acompañamiento',
  'acompañamientos',
  'ingredientes',
  'combo',
]);

export const limpiarIngrediente = (x: string) => {
  let s = String(x || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  for (let i = 0; i < 4 && CANTIDAD.test(s); i++) s = s.replace(CANTIDAD, '').trim();

  return s
    .replace(CORTE, '')
    .replace(/[.;:]+$/, '')
    .trim()
    .split(' ')
    .slice(0, 4)
    .join(' ');
};

const deDescripcion = (desc?: string | null) => {
  const vistos = new Set();
  const out = [];

  for (const parte of String(desc || '').split(/,|\by\b|\n/)) {
    const s = limpiarIngrediente(parte);
    if (s.length < 2 || s.length > 30 || GENERICOS.has(s) || vistos.has(s)) continue;
    vistos.add(s);
    out.push(s);
  }

  return out;
};

export const ingredientes = (p: Pick<Producto, 'description'>) => deDescripcion(p.description);

export type Etiqueta = 'nuevo' | 'cargado' | 'compartir';

export const ETIQUETAS: Record<Etiqueta, string> = {
  nuevo: 'Nuevo',
  cargado: 'Bien cargado',
  compartir: 'Para compartir',
};

export interface Tienda {
  todos: Producto[];
  nuevos: Producto[];
  cargados: Producto[];
  compartir: Producto[];
  economicos: Producto[];
  bebidas: Producto[];
  adiciones: Producto[];
  categorias: { nombre: string; n: number; muestra: Producto }[];
  etiquetas: (p: Producto) => Etiqueta[];
}

export function armarTienda(productos: Producto[]): Tienda {
  const todos = productos.filter((p) => p.available !== false);
  const platos = todos.filter(esPlato);
  const nuevos = [...platos].sort((a, b) => b.id - a.id).slice(0, 8);

  const cargados = [...platos]
    .sort((a, b) => ingredientes(b).length - ingredientes(a).length || b.price - a.price)
    .slice(0, 10);

  const compartir = platos
    .filter(
      (p) =>
        /familiar|compartir|pa.?dos|sobrada|combo [234]/.test(
          sinTildes(`${p.category} ${p.title}`),
        ) || p.price >= 38000,
    )
    .sort((a, b) => b.price - a.price)
    .slice(0, 10);

  const economicos = platos
    .filter((p) => p.price <= 15000)
    .sort((a, b) => a.price - b.price)
    .slice(0, 12);

  const porCat = new Map<string, Producto[]>();
  for (const p of todos) porCat.set(p.category, [...(porCat.get(p.category) ?? []), p]);

  const categorias = [...porCat.entries()]
    .sort(([a], [b]) => ordenCategorias(a, b))
    .map(([nombre, ps]) => ({
      nombre,
      n: ps.length,
      muestra: [...ps].sort((a, b) => b.price - a.price)[0],
    }));

  const idsNuevos = new Set(nuevos.slice(0, 6).map((p) => p.id));
  const idsCargados = new Set(cargados.slice(0, 6).map((p) => p.id));
  const idsCompartir = new Set(compartir.map((p) => p.id));

  return {
    todos,
    nuevos,
    cargados,
    compartir,
    economicos,
    bebidas: todos.filter(esBebida),
    adiciones: todos.filter(esAdicion),
    categorias,
    etiquetas: (p) =>
      [
        idsNuevos.has(p.id) && 'nuevo',
        idsCargados.has(p.id) && 'cargado',
        idsCompartir.has(p.id) && 'compartir',
      ].filter(Boolean) as Etiqueta[],
  };
}

/** Sugerencias para completar un pedido: bebidas y adiciones que aún no lleva. */
export function complementos(t: Tienda, yaLleva: Set<number>, n = 6) {
  const bebidas = t.bebidas.filter((p) => !yaLleva.has(p.id) && p.price <= 6000);
  const adiciones = t.adiciones.filter((p) => !yaLleva.has(p.id));
  const out: Producto[] = [];

  for (let i = 0; out.length < n && (i < bebidas.length || i < adiciones.length); i++) {
    if (bebidas[i]) out.push(bebidas[i]);
    if (adiciones[i] && out.length < n) out.push(adiciones[i]);
  }

  return out;
}

// ---------- Filtros del catálogo ----------
export const RANGOS = [
  { clave: 'hasta10', texto: 'Hasta $10.000', min: 0, max: 10000 },
  { clave: '10a20', texto: '$10.000 a $20.000', min: 10000, max: 20000 },
  { clave: '20a40', texto: '$20.000 a $40.000', min: 20000, max: 40000 },
  { clave: 'mas40', texto: 'Más de $40.000', min: 40000, max: Infinity },
] as const;

export const ORDENES = [
  { clave: 'recomendado', texto: 'Recomendados' },
  { clave: 'menor', texto: 'Menor precio' },
  { clave: 'mayor', texto: 'Mayor precio' },
  { clave: 'nuevos', texto: 'Más nuevos' },
  { clave: 'az', texto: 'Nombre (A–Z)' },
] as const;

export interface Filtros {
  q: string;
  cats: string[];
  rango: string;
  tag: string;
  orden: string;
}

export function filtrar(t: Tienda, f: Filtros): Producto[] {
  const q = sinTildes(f.q.trim());
  const rango = RANGOS.find((r) => r.clave === f.rango);

  const lista = t.todos.filter(
    (p) =>
      (!f.cats.length || f.cats.includes(p.category)) &&
      (!rango || (p.price >= rango.min && p.price < rango.max)) &&
      (!f.tag || t.etiquetas(p).includes(f.tag as Etiqueta)) &&
      (!q || sinTildes(`${p.title} ${p.description ?? ''} ${p.category}`).includes(q)),
  );

  const orden: Record<string, (a: Producto, b: Producto) => number> = {
    recomendado: (a, b) =>
      ordenCategorias(a.category, b.category) || t.etiquetas(b).length - t.etiquetas(a).length,
    menor: (a, b) => a.price - b.price,
    mayor: (a, b) => b.price - a.price,
    nuevos: (a, b) => b.id - a.id,
    az: (a, b) => a.title.localeCompare(b.title, 'es'),
  };
  return lista.sort(orden[f.orden] ?? orden.recomendado);
}
