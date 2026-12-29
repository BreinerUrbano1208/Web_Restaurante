// Mesas del local.
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { ROLES } = require('../config/roles');
const { ACTIVOS, SELECT_MESAS, aMesa, validar, obtenerMesa } = require('../modelos/mesa');
const { error } = require('../utilidades/respuestas');
const { parseId } = require('../utilidades/validaciones');

function bearerCliente(req) {
  try {
    const h = req.headers.authorization || '';
    if (!h.startsWith('Bearer ')) return null;
    const d = jwt.verify(h.slice(7), process.env.JWT_SECRET);
    return d.rol === ROLES.CLIENTE ? d.uid : null;
  } catch {
    return null;
  }
}

// occupied = tiene pedidos activos; mine = el cliente que consulta tiene pedidos activos ahí.
async function listarMesasDisponibles(req, res) {
  const uid = bearerCliente(req);

  const { rows } = await pool.query(
    `select m.id, m.numero, m.capacidad, m.zona, m.tipo, m.mesero_id, u.nombre as mesero,
            count(p.id)::int as activos,
            coalesce(bool_or(p.usuario_id = $2), false) as mia
       from mesas m
       left join usuarios u on u.id = m.mesero_id
       left join pedidos p on p.numero_mesa = m.numero and p.tipo = 'mesa' and p.estado = any($1::text[])
      where m.activa = true group by m.id, u.nombre order by m.numero`,
    [ACTIVOS, uid],
  );

  res.json(
    rows.map((r) => ({
      id: r.id,
      number: r.numero,
      capacity: r.capacidad,
      zone: r.zona,
      type: r.tipo,
      waiterName: r.mesero || null,
      occupied: r.activos > 0,
      mine: r.mia,
    })),
  );
}

async function listarMesas(req, res) {
  const { rows } = await pool.query(`${SELECT_MESAS} group by m.id, u.nombre order by m.numero`, [
    ACTIVOS,
  ]);
  res.json(rows.map(aMesa));
}

async function crearMesa(req, res) {
  const { fallo, out } = validar(req.body || {}, { parcial: false });
  if (fallo) return error(res, 400, fallo);
  const cols = Object.keys(out);

  try {
    const { rows } = await pool.query(
      `insert into mesas (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      cols.map((c) => out[c]),
    );
    res.status(201).json(await obtenerMesa(rows[0].id));
  } catch (e) {
    if (e.code === '23505') return error(res, 409, `La mesa ${out.numero} ya está registrada.`);
    if (e.code === '23503') return error(res, 400, 'Ese mesero no existe.');
    throw e;
  }
}

async function editarMesa(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const { fallo, out } = validar(req.body || {}, { parcial: true });
  if (fallo) return error(res, 400, fallo);
  if (!Object.keys(out).length) return error(res, 400, 'No hay nada que cambiar.');

  const actual = await obtenerMesa(id);
  if (!actual) return error(res, 404, 'Mesa no encontrada.');

  if (
    actual.occupied &&
    ((out.numero !== undefined && out.numero !== actual.number) || out.activa === false)
  ) {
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
}

// Los pedidos guardan el número de mesa, así que borrar una mesa no daña el historial.
async function eliminarMesa(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const actual = await obtenerMesa(id);
  if (!actual) return error(res, 404, 'Mesa no encontrada.');

  if (actual.occupied)
    return error(res, 409, 'La mesa tiene pedidos activos y no se puede eliminar.');

  await pool.query('delete from mesas where id = $1', [id]);
  res.status(204).end();
}

module.exports = {
  listarMesasDisponibles,
  listarMesas,
  crearMesa,
  editarMesa,
  eliminarMesa,
};
