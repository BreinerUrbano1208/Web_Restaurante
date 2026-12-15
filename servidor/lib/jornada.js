const express = require('express');
const pool = require('./db');
const bcrypt = require('bcryptjs');
const { METODOS_PAGO, error, asyncH, igual, limitador } = require('./helpers');
const { soloAdmin, cajeroAdmin, claveDe, ROLES } = require('./auth');

const router = express.Router();
const ACTIVOS = ['RECIBIDO', 'EN_PREPARACION', 'LISTO', 'EN_CAMINO'];

const limiteCierre = limitador(8, 10 * 60 * 1000, 'Demasiados intentos de cierre. Espera unos minutos.');
const limiteApertura = limitador(8, 10 * 60 * 1000, 'Demasiados intentos de apertura. Espera unos minutos.');
const NOMBRE_ROL = { admin: 'Administrador', cajero: 'Cajero' };

// Confirma la contraseña de quien hace la acción y devuelve su nombre (o null si la clave no es la suya).
async function confirmarClave(req) {
  const clave = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!clave) return null;
  if (req.uid) {
    const u = await pool.query('select nombre, password_hash from usuarios where id = $1', [req.uid]);
    if (!u.rowCount || !(await bcrypt.compare(clave, u.rows[0].password_hash))) return null;
    return u.rows[0].nombre || NOMBRE_ROL[req.rol] || req.rol;
  }
  const esperada = claveDe(req.rol);
  return esperada && igual(clave, esperada) ? NOMBRE_ROL[req.rol] || req.rol : null;
}

const suma = (filas, campo) => Math.round(filas.reduce((s, f) => s + Number(f[campo] || 0), 0) * 100) / 100;

// Resumen de una jornada: las ventas cuentan solo pedidos ENTREGADOS de esa jornada.
// total = ventas. Las propinas (tips), el impuesto (inc) y los domicilios pagados por transferencia (deliveryFees) van aparte para no mezclarlos con las ventas.
async function resumenDe(db, jornadaId) {
  const r = (await db.query(
    `select count(*) filter (where estado = 'ENTREGADO')::int as pedidos,
            coalesce(sum(total) filter (where estado = 'ENTREGADO'), 0) as total,
            count(*) filter (where estado = 'CANCELADO')::int as cancelados,
            count(*) filter (where estado = any($2::text[]))::int as activos
       from pedidos where jornada_id = $1`, [jornadaId, ACTIVOS])).rows[0];

  const metodos = (await db.query(
    `select metodo_pago, count(*)::int as pedidos, sum(total) as total, sum(propina) as propinas, sum(inc) as inc,
            sum(coalesce((to_jsonb(pedidos) ->> 'valor_domicilio')::numeric, 0)) as domicilios -- 0 si aún falta la migración 014
       from pedidos where jornada_id = $1 and estado = 'ENTREGADO' group by metodo_pago`, [jornadaId])).rows;

  const total = Number(r.total);
  return {
    total,
    orders: r.pedidos,
    cancelled: r.cancelados,
    active: r.activos,
    tips: suma(metodos, 'propinas'),
    inc: suma(metodos, 'inc'),
    deliveryFees: suma(metodos, 'domicilios'),
    averageTicket: r.pedidos ? Math.round(total / r.pedidos) : 0,
    byMethod: METODOS_PAGO.map((m) => {
      const f = metodos.find((x) => x.metodo_pago === m);
      return { method: m, orders: f ? f.pedidos : 0, total: f ? Number(f.total) : 0, tips: f ? Number(f.propinas || 0) : 0, inc: f ? Number(f.inc || 0) : 0,
        deliveryFees: f ? Number(f.domicilios || 0) : 0 };
    }),
  };
}

const aJornada = (j, resumen) => ({
  id: j.id,
  open: j.cerrada_en === null,
  openedAt: j.abierta_en.getTime(),
  closedAt: j.cerrada_en ? j.cerrada_en.getTime() : null,
  openedBy: j.abierta_por,
  openedByName: j.abierta_por_nombre || null,
  openingCash: Number(j.caja_inicial || 0),
  note: j.nota || null,
  closedBy: j.cerrada_por,
  closedByName: j.cerrada_por_nombre || null,
  ...resumen,
});

// ---------- Público: ¿el restaurante está abierto? ----------
router.get('/jornada/status', asyncH(async (req, res) => {
  const { rows } = await pool.query('select id, abierta_en from jornadas where cerrada_en is null');
  res.json(rows.length ? { open: true, openedAt: rows[0].abierta_en.getTime() } : { open: false, openedAt: null });
}));

// ---------- Cajero: abrir el sistema (empieza la jornada) ----------
// El día de la jornada lo pone el servidor (la fecha y hora en que se abre); no se elige.
// Se confirma con la contraseña de quien abre, y queda guardado su nombre.
router.post('/jornada/open', cajeroAdmin, limiteApertura, asyncH(async (req, res) => {
  try {
    const caja = Number(req.body?.openingCash ?? 0);
    if (!Number.isFinite(caja) || caja < 0 || caja > 100000000) return error(res, 400, 'El dinero inicial no es válido.');
    const nota = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : null;
    const nombre = await confirmarClave(req);
    if (!nombre) return error(res, 401, 'Contraseña incorrecta. La caja sigue cerrada.');
    const { rows } = await pool.query(
      'insert into jornadas (abierta_por, abierta_por_nombre, caja_inicial, nota) values ($1, $2, $3, $4) returning *',
      [req.rol, nombre, caja, nota || null]);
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
  // Se confirma con la contraseña de la cuenta de quien cierra (cajero o administrador).
  const nombre = await confirmarClave(req);
  if (!nombre) return error(res, 401, 'Contraseña incorrecta. La jornada sigue abierta.');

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
      'update jornadas set cerrada_en = now(), cerrada_por = $2, cerrada_por_nombre = $4, resumen = $3 where id = $1 returning *',
      [id, req.rol === ROLES.ADMIN ? 'admin' : 'cajero', JSON.stringify(resumen), nombre]);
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

// ---------- Administrador: historial de jornadas ----------
// Por defecto solo las cerradas (así lo usa la app). Con ?open=1 va primero la que esté abierta, con sus cuentas al momento.
router.get('/admin/jornadas', soloAdmin, asyncH(async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 60, 1), 200);
  const { rows } = await pool.query(
    'select * from jornadas where cerrada_en is not null order by cerrada_en desc limit $1', [limit]);
  // Los cierres viejos se guardaron sin propinas: se completan con los pedidos de esa jornada.
  const sinPropinas = rows.filter((j) => j.resumen?.tips === undefined).map((j) => j.id);
  const extra = sinPropinas.length ? (await pool.query(
    `select jornada_id, metodo_pago, sum(propina) as propinas, sum(inc) as inc
       from pedidos where estado = 'ENTREGADO' and jornada_id = any($1::int[]) group by jornada_id, metodo_pago`, [sinPropinas])).rows : [];
  const completar = (j) => {
    const resumen = j.resumen || {};
    if (resumen.tips !== undefined) return resumen;
    const suyas = extra.filter((x) => x.jornada_id === j.id);
    return {
      ...resumen, tips: suma(suyas, 'propinas'), inc: suma(suyas, 'inc'),
      byMethod: (resumen.byMethod || []).map((m) => {
        const f = suyas.filter((x) => x.metodo_pago === m.method);
        return { ...m, tips: suma(f, 'propinas'), inc: suma(f, 'inc') };
      }),
    };
  };
  const abiertas = req.query.open === '1'
    ? (await pool.query('select * from jornadas where cerrada_en is null')).rows : [];
  const lista = [];
  for (const j of abiertas) lista.push(aJornada(j, await resumenDe(pool, j.id)));
  res.json([...lista, ...rows.map((j) => aJornada(j, completar(j)))]);
}));

module.exports = router;
