// Historial de pedidos y detalle de cada jornada.
const pool = require('../config/db');
const { SELECT_PEDIDOS, aPedido, CERRADOS, TZ } = require('../modelos/pedido');
const { error } = require('../utilidades/respuestas');
const { parseId } = require('../utilidades/validaciones');

// Todo lo que se pidió en una jornada (abierta o cerrada), con productos, opciones y quién atendió.
async function detalleDeJornada(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');

  const { rows } = await pool.query(
    `${SELECT_PEDIDOS} where p.jornada_id = $1 group by p.id order by p.id`,
    [id],
  );
  res.json(rows.map(aPedido));
}

// Historial: pedidos entregados y cancelados.
// Filtros: ?q=texto (nombre o celular)  ?status=ENTREGADO|CANCELADO  ?from=2026-11-01  ?to=2026-11-09  ?limit=100  ?offset=0
async function historialDePedidos(req, res) {
  const where = [];
  const params = [];

  const add = (valor) => {
    params.push(valor);
    return `$${params.length}`;
  };

  if (req.query.status) {
    const estado = String(req.query.status).toUpperCase();
    if (!CERRADOS.includes(estado)) return error(res, 400, 'Usa ENTREGADO o CANCELADO.');
    where.push(`p.estado = ${add(estado)}`);
  } else {
    where.push(`p.estado = any(${add(CERRADOS)}::text[])`);
  }

  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';

  if (q) {
    const patron = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    const ref = add(patron);
    where.push(`(p.nombre_cliente ilike ${ref} or p.celular like ${ref})`);
  }

  const esFecha = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

  if (req.query.from) {
    if (!esFecha(String(req.query.from)))
      return error(res, 400, 'La fecha "from" debe ser AAAA-MM-DD.');

    where.push(`p.creado_en >= (${add(req.query.from)}::date)::timestamp at time zone ${add(TZ)}`);
  }

  if (req.query.to) {
    if (!esFecha(String(req.query.to)))
      return error(res, 400, 'La fecha "to" debe ser AAAA-MM-DD.');

    where.push(
      `p.creado_en < ((${add(req.query.to)}::date + 1))::timestamp at time zone ${add(TZ)}`,
    );
  }

  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 300);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

  const { rows } = await pool.query(
    `${SELECT_PEDIDOS} where ${where.join(' and ')} group by p.id
      order by p.creado_en desc, p.id desc limit ${limit} offset ${offset}`,
    params,
  );
  res.json(rows.map(aPedido));
}

module.exports = { detalleDeJornada, historialDePedidos };
