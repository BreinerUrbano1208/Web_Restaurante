const express = require('express');
const pool = require('./db');
const bcrypt = require('bcryptjs');
const { METODOS_PAGO, error, asyncH, igual, limitador } = require('./helpers');
const { soloAdmin, cajeroAdmin, claveDe, ROLES } = require('./auth');

const router = express.Router();
const ACTIVOS = ['RECIBIDO', 'EN_PREPARACION', 'LISTO', 'EN_CAMINO'];

const limiteCierre = limitador(8, 10 * 60 * 1000, 'Demasiados intentos de cierre. Espera unos minutos.');

// Resumen de una jornada: las ventas cuentan solo pedidos ENTREGADOS de esa jornada.
async function resumenDe(db, jornadaId) {
  const r = (await db.query(
    `select count(*) filter (where estado = 'ENTREGADO')::int as pedidos,
            coalesce(sum(total) filter (where estado = 'ENTREGADO'), 0) as total,
            count(*) filter (where estado = 'CANCELADO')::int as cancelados,
            count(*) filter (where estado = any($2::text[]))::int as activos
       from pedidos where jornada_id = $1`, [jornadaId, ACTIVOS])).rows[0];

  const metodos = (await db.query(
    `select metodo_pago, count(*)::int as pedidos, sum(total) as total
       from pedidos where jornada_id = $1 and estado = 'ENTREGADO' group by metodo_pago`, [jornadaId])).rows;

  const total = Number(r.total);
  return {
    total,
    orders: r.pedidos,
    cancelled: r.cancelados,
    active: r.activos,
    averageTicket: r.pedidos ? Math.round(total / r.pedidos) : 0,
    byMethod: METODOS_PAGO.map((m) => {
      const f = metodos.find((x) => x.metodo_pago === m);
      return { method: m, orders: f ? f.pedidos : 0, total: f ? Number(f.total) : 0 };
    }),
  };
}

const aJornada = (j, resumen) => ({
  id: j.id,
  open: j.cerrada_en === null,
  openedAt: j.abierta_en.getTime(),
  closedAt: j.cerrada_en ? j.cerrada_en.getTime() : null,
  openedBy: j.abierta_por,
  openingCash: Number(j.caja_inicial || 0),
  note: j.nota || null,
  closedBy: j.cerrada_por,
  ...resumen,
});

// ---------- Público: ¿el restaurante está abierto? ----------
router.get('/jornada/status', asyncH(async (req, res) => {
  const { rows } = await pool.query('select id, abierta_en from jornadas where cerrada_en is null');
  res.json(rows.length ? { open: true, openedAt: rows[0].abierta_en.getTime() } : { open: false, openedAt: null });
}));

// ---------- Cajero: abrir el sistema (empieza la jornada) ----------
router.post('/jornada/open', cajeroAdmin, asyncH(async (req, res) => {
  try {
    const caja = Number(req.body?.openingCash ?? 0);
    if (!Number.isFinite(caja) || caja < 0 || caja > 100000000) return error(res, 400, 'El dinero inicial no es válido.');
    const nota = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : null;
    const { rows } = await pool.query(
      'insert into jornadas (abierta_por, caja_inicial, nota) values ($1, $2, $3) returning *', [req.rol, caja, nota || null]);
    res.status(201).json(aJornada(rows[0], await resumenDe(pool, rows[0].id)));
  } catch (e) {
    if (e.code === '23505') return error(res, 409, 'Ya hay una jornada abierta.');
    throw e;
  }
}));

// ---------- Cajero y administrador: resumen en vivo de la jornada abierta ----------
router.get('/jornada/summary', cajeroAdmin, asyncH(async (req, res) => {
  const { rows } = await pool.query('select * from jornadas where cerrada_en is null');
  if (!rows.length) return res.json({ open: false });
  res.json(aJornada(rows[0], await resumenDe(pool, rows[0].id)));
}));

// ---------- Cerrar la jornada (cierre de caja) ----------
// Pide la contraseña de quien cierra (cajero o administrador) para evitar cierres por error.
router.post('/jornada/close', cajeroAdmin, limiteCierre, asyncH(async (req, res) => {
  const clave = typeof req.body?.password === 'string' ? req.body.password : '';
  // Se confirma con la contraseña de la cuenta de quien cierra (cajero o administrador).
  let correcta = false;
  if (clave && req.uid) {
    const u = await pool.query('select password_hash from usuarios where id = $1', [req.uid]);
    correcta = u.rowCount > 0 && (await bcrypt.compare(clave, u.rows[0].password_hash));
  } else if (clave) {
    const esperada = claveDe(req.rol);
    correcta = !!esperada && igual(clave, esperada);
  }
  if (!correcta) return error(res, 401, 'Contraseña incorrecta. La jornada sigue abierta.');

  const client = await pool.connect();
  try {
    await client.query('begin');
    const j = await client.query('select * from jornadas where cerrada_en is null for update');
    if (!j.rowCount) {
      await client.query('rollback');
      return error(res, 409, 'No hay una jornada abierta.');
    }
    const id = j.rows[0].id;
    const resumen = await resumenDe(client, id);
    if (resumen.active > 0) {
      await client.query('rollback');
      return error(res, 409, `Hay ${resumen.active} pedido(s) sin terminar. Entrégalos o cancélalos antes de cerrar.`);
    }
    const cerrada = await client.query(
      'update jornadas set cerrada_en = now(), cerrada_por = $2, resumen = $3 where id = $1 returning *',
      [id, req.rol === ROLES.ADMIN ? 'admin' : 'cajero', JSON.stringify(resumen)]);
    await client.query('commit');
    res.json(aJornada(cerrada.rows[0], resumen));
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}));

// ---------- Administrador: pedidos de una jornada (evidencia del cierre) ----------
router.get('/admin/jornadas/:id/orders', soloAdmin, asyncH(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return error(res, 400, 'Id no válido.');
  const { rows } = await pool.query(
    `select id, nombre_cliente, tipo, numero_mesa, estado, metodo_pago, total, creado_en
       from pedidos where jornada_id = $1 order by id`, [id]);
  res.json(rows.map((r) => ({
    id: r.id, customerName: r.nombre_cliente, type: r.tipo, tableNumber: r.numero_mesa,
    status: r.estado, paymentMethod: r.metodo_pago, total: Number(r.total), createdAt: r.creado_en.getTime(),
  })));
}));

// ---------- Administrador: historial de jornadas cerradas ----------
router.get('/admin/jornadas', soloAdmin, asyncH(async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 60, 1), 200);
  const { rows } = await pool.query(
    'select * from jornadas where cerrada_en is not null order by cerrada_en desc limit $1', [limit]);
  res.json(rows.map((j) => aJornada(j, j.resumen || {})));
}));

module.exports = router;
