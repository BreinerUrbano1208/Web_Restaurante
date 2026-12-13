const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('./db');
const { error, asyncH } = require('./helpers');
const { soloAdmin, salon, ROLES } = require('./auth');

const router = express.Router();
const ACTIVOS = ['RECIBIDO', 'EN_PREPARACION', 'LISTO'];
const TIPOS = ['mesa', 'barra', 'sofa', 'vip'];

const parseId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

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
  const { rows } = await pool.query(`${SELECT_MESAS} where m.id = $2 group by m.id, u.nombre`, [ACTIVOS, id]);
  return rows.length ? aMesa(rows[0]) : null;
}

const texto = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

function validar(b0, { parcial }) {
  // La app envía null en los campos que no cambia: se tratan como ausentes (salvo waiterId, donde null = sin mesero).
  const b = Object.fromEntries(Object.entries(b0 || {}).filter(([k, v]) => v !== null || k === 'waiterId'));
  const out = {};
  if (!parcial || b.number !== undefined) {
    const n = Number(b.number);
    if (!Number.isInteger(n) || n < 1 || n > 200) return { fallo: 'El número de mesa debe estar entre 1 y 200.' };
    out.numero = n;
  }
  if (!parcial || b.capacity !== undefined) {
    const c = b.capacity === undefined ? 4 : Number(b.capacity);
    if (!Number.isInteger(c) || c < 1 || c > 50) return { fallo: 'La capacidad debe estar entre 1 y 50 personas.' };
    out.capacidad = c;
  }
  for (const [campo, col] of [['active', 'activa'], ['joinable', 'unible'], ['acceptsReservations', 'acepta_reservas'], ['suggestTip', 'propina_sugerida']]) {
    if (b[campo] !== undefined) {
      if (typeof b[campo] !== 'boolean') return { fallo: `El campo ${campo} debe ser verdadero o falso.` };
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

function bearerCliente(req) {
  try {
    const h = req.headers.authorization || '';
    if (!h.startsWith('Bearer ')) return null;
    const d = jwt.verify(h.slice(7), process.env.JWT_SECRET);
    return d.rol === ROLES.CLIENTE ? d.uid : null;
  } catch { return null; }
}

// ---------- Público: mesas que el cliente puede elegir ----------
// occupied = tiene pedidos activos; mine = el cliente que consulta tiene pedidos activos ahí.
router.get('/tables', asyncH(async (req, res) => {
  const uid = bearerCliente(req);
  const { rows } = await pool.query(
    `select m.id, m.numero, m.capacidad, m.zona, m.tipo, m.mesero_id, u.nombre as mesero,
            count(p.id)::int as activos,
            coalesce(bool_or(p.usuario_id = $2), false) as mia
       from mesas m
       left join usuarios u on u.id = m.mesero_id
       left join pedidos p on p.numero_mesa = m.numero and p.tipo = 'mesa' and p.estado = any($1::text[])
      where m.activa = true group by m.id, u.nombre order by m.numero`, [ACTIVOS, uid]);
  res.json(rows.map((r) => ({
    id: r.id, number: r.numero, capacity: r.capacidad, zone: r.zona, type: r.tipo,
    waiterName: r.mesero || null, occupied: r.activos > 0, mine: r.mia,
  })));
}));

// ---------- Salón y administrador ----------
router.get('/admin/tables', salon, asyncH(async (req, res) => {
  const { rows } = await pool.query(`${SELECT_MESAS} group by m.id, u.nombre order by m.numero`, [ACTIVOS]);
  res.json(rows.map(aMesa));
}));

router.post('/admin/tables', soloAdmin, asyncH(async (req, res) => {
  const { fallo, out } = validar(req.body || {}, { parcial: false });
  if (fallo) return error(res, 400, fallo);
  const cols = Object.keys(out);
  try {
    const { rows } = await pool.query(
      `insert into mesas (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      cols.map((c) => out[c]));
    res.status(201).json(await obtenerMesa(rows[0].id));
  } catch (e) {
    if (e.code === '23505') return error(res, 409, `La mesa ${out.numero} ya está registrada.`);
    if (e.code === '23503') return error(res, 400, 'Ese mesero no existe.');
    throw e;
  }
}));

router.put('/admin/tables/:id', soloAdmin, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const { fallo, out } = validar(req.body || {}, { parcial: true });
  if (fallo) return error(res, 400, fallo);
  if (!Object.keys(out).length) return error(res, 400, 'No hay nada que cambiar.');

  const actual = await obtenerMesa(id);
  if (!actual) return error(res, 404, 'Mesa no encontrada.');
  if (actual.occupied && ((out.numero !== undefined && out.numero !== actual.number) || out.activa === false)) {
    return error(res, 409, 'La mesa tiene pedidos activos. Termina o cambia esos pedidos primero.');
  }

  const sets = [];
  const params = [id];
  for (const [col, val] of Object.entries(out)) {
    params.push(val);
    sets.push(`${col} = $${params.length}`);
  }
  try {
    await pool.query(`update mesas set ${sets.join(', ')} where id = $1`, params);
  } catch (e) {
    if (e.code === '23505') return error(res, 409, `La mesa ${out.numero} ya está registrada.`);
    if (e.code === '23503') return error(res, 400, 'Ese mesero no existe.');
    throw e;
  }
  res.json(await obtenerMesa(id));
}));

// Los pedidos guardan el número de mesa, así que borrar una mesa no daña el historial.
router.delete('/admin/tables/:id', soloAdmin, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const actual = await obtenerMesa(id);
  if (!actual) return error(res, 404, 'Mesa no encontrada.');
  if (actual.occupied) return error(res, 409, 'La mesa tiene pedidos activos y no se puede eliminar.');
  await pool.query('delete from mesas where id = $1', [id]);
  res.status(204).end();
}));

module.exports = router;
