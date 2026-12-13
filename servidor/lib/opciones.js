// Personalización de productos: ingredientes que se pueden quitar y grupos de opciones
// (sabores obligatorios, adiciones con precio, etc.).
//
// opciones de un producto:
//   { removable: ["Cebolla", ...] | null,   // null = se sacan de la descripción
//     groups: [{ name: "Sabor", min: 1, max: 1, options: [{ name: "BBQ", price: 0 }] }] }

const texto = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Ingredientes según la descripción ("Pan, carne, queso y tocineta"). Igual que en la web. */
const deDescripcion = (desc) => String(desc || '').split(/,|\by\b|\n/).map((x) => x.trim()).filter((x) => x.length > 1 && x.length < 40);

/** Lo que el cliente puede quitar de un producto. */
function quitables(prod) {
  const o = prod.opciones;
  if (o && Array.isArray(o.removable)) return o.removable;
  const ing = deDescripcion(prod.descripcion);
  return ing.length > 1 ? ing : [];
}

/** Valida lo que manda el administrador. Devuelve { fallo } o { valor } (null = sin personalización). */
function validarOpciones(o) {
  if (o === null || o === undefined) return { valor: null };
  if (typeof o !== 'object' || Array.isArray(o)) return { fallo: 'La personalización no es válida.' };

  let removable = null;
  if (o.removable !== null && o.removable !== undefined) {
    if (!Array.isArray(o.removable) || o.removable.length > 15) return { fallo: 'Máximo 15 ingredientes para quitar.' };
    removable = [...new Set(o.removable.map((x) => texto(x, 40)).filter(Boolean))];
  }

  const grupos = o.groups === undefined ? [] : o.groups;
  if (!Array.isArray(grupos) || grupos.length > 6) return { fallo: 'Máximo 6 grupos de opciones por producto.' };
  const groups = [];
  const nombres = new Set();
  for (const g of grupos) {
    const name = texto(g?.name, 30);
    if (!name) return { fallo: 'Cada grupo de opciones necesita un nombre (ej. Sabor, Adiciones).' };
    if (nombres.has(name.toLowerCase())) return { fallo: `El grupo "${name}" está repetido.` };
    nombres.add(name.toLowerCase());
    if (!Array.isArray(g.options) || !g.options.length || g.options.length > 15) {
      return { fallo: `El grupo "${name}" debe tener entre 1 y 15 opciones.` };
    }
    const options = [];
    const vistas = new Set();
    for (const op of g.options) {
      const n = texto(op?.name, 40);
      const price = op?.price === undefined || op?.price === '' ? 0 : Number(op.price);
      if (!n) return { fallo: `Hay una opción sin nombre en "${name}".` };
      if (vistas.has(n.toLowerCase())) return { fallo: `La opción "${n}" está repetida en "${name}".` };
      vistas.add(n.toLowerCase());
      if (!Number.isInteger(price) || price < 0 || price > 1000000) return { fallo: `El precio de "${n}" no es válido.` };
      options.push({ name: n, price });
    }
    const min = Number(g.min ?? 0);
    const max = Number(g.max ?? options.length);
    if (!Number.isInteger(min) || min < 0 || min > options.length) return { fallo: `El mínimo de "${name}" no es válido.` };
    if (!Number.isInteger(max) || max < Math.max(1, min) || max > options.length) return { fallo: `El máximo de "${name}" no es válido.` };
    groups.push({ name, min, max, options });
  }
  if (removable === null && !groups.length) return { valor: null };
  return { valor: { removable, groups } };
}

/**
 * Revisa lo que eligió el cliente para un producto.
 * Devuelve { fallo } o { remove, choices, extra (pesos por unidad), clave }.
 */
function revisarEleccion(prod, it) {
  const quitar = it?.remove === undefined || it?.remove === null ? [] : it.remove;
  const elegir = it?.choices === undefined || it?.choices === null ? [] : it.choices;
  if (!Array.isArray(quitar) || quitar.length > 15 || !Array.isArray(elegir) || elegir.length > 40) {
    return { fallo: `La personalización de ${prod.titulo} no es válida.` };
  }

  const permitidos = quitables(prod);
  const remove = [];
  for (const q of quitar) {
    const t = texto(q, 40);
    const real = permitidos.find((x) => x.toLowerCase() === t.toLowerCase());
    if (!real) return { fallo: `A ${prod.titulo} no se le puede quitar "${t}".` };
    if (!remove.includes(real)) remove.push(real);
  }

  const grupos = prod.opciones?.groups || [];
  const choices = [];
  let extra = 0;
  for (const c of elegir) {
    const g = grupos.find((x) => x.name.toLowerCase() === texto(c?.group, 30).toLowerCase());
    const op = g?.options.find((x) => x.name.toLowerCase() === texto(c?.option, 40).toLowerCase());
    if (!g || !op) return { fallo: `Una opción de ${prod.titulo} ya no existe. Vuelve a elegirla.` };
    if (choices.some((x) => x.group === g.name && x.option === op.name)) continue;
    choices.push({ group: g.name, option: op.name, price: op.price });
    extra += op.price;
  }
  for (const g of grupos) {
    const n = choices.filter((x) => x.group === g.name).length;
    if (n < g.min) return { fallo: g.min === 1 ? `Elige ${g.name.toLowerCase()} para ${prod.titulo}.` : `Elige al menos ${g.min} en "${g.name}" para ${prod.titulo}.` };
    if (n > g.max) return { fallo: `En "${g.name}" de ${prod.titulo} puedes elegir máximo ${g.max}.` };
  }

  // Mismo orden siempre, para juntar líneas iguales.
  remove.sort();
  const orden = (x) => grupos.findIndex((g) => g.name === x.group) * 100 + grupos.find((g) => g.name === x.group).options.findIndex((o) => o.name === x.option);
  choices.sort((a, b) => orden(a) - orden(b));
  const clave = `${prod.id}|${remove.join(',')}|${choices.map((x) => `${x.group}:${x.option}`).join(',')}`;
  return { remove, choices, extra, clave };
}

module.exports = { validarOpciones, revisarEleccion, quitables };
