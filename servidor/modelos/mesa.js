// Modelo de mesa.
const pool = require('../config/db');
const { texto, parseId } = require('../utilidades/validaciones');

const ACTIVOS = ['RECIBIDO', 'EN_PREPARACION', 'LISTO'];
const TIPOS = ['mesa', 'barra', 'sofa', 'vip'];

// Una mesa está ocupada si tiene al menos un pedido activo (Recibido, En preparación o Listo).
const SELECT_MESAS = `
  select m.*, u.nombre as mesero_nombre,
         count(p.id)::int as pedidos_activos,
         coalesce(array_agg(p.id order by p.id) filter (where p.id is not null), '{}') as ids_pedidos
    from mesas m
    left join usuarios u on u.id = m.mesero_id
    left join pedidos p on p.numero_mesa = m.numero and p.tipo = 'mesa' and p.estado = any($1::text[])`;

const aMesa = (r) => ({
  id: r.id,
  number: r.numero,
  capacity: r.capacidad,
  active: r.activa,
  occupied: r.pedidos_activos > 0,
  activeOrders: r.pedidos_activos,
  orderIds: r.ids_pedidos,
  zone: r.zona,
  type: r.tipo,
  waiterId: r.mesero_id,
  waiterName: r.mesero_nombre || null,
  joinable: r.unible,
  acceptsReservations: r.acepta_reservas,
  suggestTip: r.propina_sugerida,
});

async function obtenerMesa(id) {
  const { rows } = await pool.query(`${SELECT_MESAS} where m.id = $2 group by m.id, u.nombre`, [
    ACTIVOS,
    id,
  ]);
  return rows.length ? aMesa(rows[0]) : null;
}

function validar(b0, { parcial }) {
  // La app envía null en los campos que no cambia: se tratan como ausentes (salvo waiterId, donde null = sin mesero).
  const b = Object.fromEntries(
    Object.entries(b0 || {}).filter(([k, v]) => v !== null || k === 'waiterId'),
  );
  const out = {};

  if (!parcial || b.number !== undefined) {
    const n = Number(b.number);

    if (!Number.isInteger(n) || n < 1 || n > 200)
      return { fallo: 'El número de mesa debe estar entre 1 y 200.' };

    out.numero = n;
  }

  if (!parcial || b.capacity !== undefined) {
    const c = b.capacity === undefined ? 4 : Number(b.capacity);

    if (!Number.isInteger(c) || c < 1 || c > 50)
      return { fallo: 'La capacidad debe estar entre 1 y 50 personas.' };

    out.capacidad = c;
  }

  for (const [campo, col] of [
    ['active', 'activa'],
    ['joinable', 'unible'],
    ['acceptsReservations', 'acepta_reservas'],
    ['suggestTip', 'propina_sugerida'],
  ]) {
    if (b[campo] !== undefined) {
      if (typeof b[campo] !== 'boolean')
        return { fallo: `El campo ${campo} debe ser verdadero o falso.` };

      out[col] = b[campo];
    }
  }

  if (b.zone !== undefined) {
    const z = texto(b.zone, 30);
    if (!z) return { fallo: 'Escribe la zona.' };
    out.zona = z;
  }

  if (b.type !== undefined) {
    if (!TIPOS.includes(b.type)) return { fallo: 'Tipo de mesa no válido.' };
    out.tipo = b.type;
  }

  if (b.waiterId !== undefined) {
    if (b.waiterId === null) out.mesero_id = null;
    else if (parseId(b.waiterId)) out.mesero_id = parseId(b.waiterId);
    else return { fallo: 'Mesero no válido.' };
  }

  return { out };
}

module.exports = { ACTIVOS, SELECT_MESAS, aMesa, obtenerMesa, validar };
