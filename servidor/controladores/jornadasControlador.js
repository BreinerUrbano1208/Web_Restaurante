// Jornadas: abrir, resumir y cerrar la caja.
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { claveDe, ROLES } = require('../config/roles');
const { aJornada, resumenDe, suma } = require('../modelos/jornada');
const { error } = require('../utilidades/respuestas');
const { igual } = require('../utilidades/validaciones');

const NOMBRE_ROL = { admin: 'Administrador', cajero: 'Cajero' };

// Confirma la contraseña de quien hace la acción y devuelve su nombre (o null si la clave no es la suya).
async function confirmarClave(req) {
  const clave = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!clave) return null;

  if (req.uid) {
    const u = await pool.query('select nombre, password_hash from usuarios where id = $1', [
      req.uid,
    ]);
    if (!u.rowCount || !(await bcrypt.compare(clave, u.rows[0].password_hash))) return null;
    return u.rows[0].nombre || NOMBRE_ROL[req.rol] || req.rol;
  }

  const esperada = claveDe(req.rol);
  return esperada && igual(clave, esperada) ? NOMBRE_ROL[req.rol] || req.rol : null;
}

async function verEstadoJornada(req, res) {
  const { rows } = await pool.query('select id, abierta_en from jornadas where cerrada_en is null');

  res.json(
    rows.length
      ? { open: true, openedAt: rows[0].abierta_en.getTime() }
      : { open: false, openedAt: null },
  );
}

// El día de la jornada lo pone el servidor (la fecha y hora en que se abre); no se elige.
// Se confirma con la contraseña de quien abre, y queda guardado su nombre.
async function abrirJornada(req, res) {
  try {
    const caja = Number(req.body?.openingCash ?? 0);

    if (!Number.isFinite(caja) || caja < 0 || caja > 100000000)
      return error(res, 400, 'El dinero inicial no es válido.');

    const nota = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : null;
    const nombre = await confirmarClave(req);
    if (!nombre) return error(res, 401, 'Contraseña incorrecta. La caja sigue cerrada.');

    const { rows } = await pool.query(
      'insert into jornadas (abierta_por, abierta_por_nombre, caja_inicial, nota) values ($1, $2, $3, $4) returning *',
      [req.rol, nombre, caja, nota || null],
    );
    res.status(201).json(aJornada(rows[0], await resumenDe(pool, rows[0].id)));
  } catch (e) {
    if (e.code === '23505') return error(res, 409, 'Ya hay una jornada abierta.');
    throw e;
  }
}

async function verResumen(req, res) {
  const { rows } = await pool.query('select * from jornadas where cerrada_en is null');
  if (!rows.length) return res.json({ open: false });
  res.json(aJornada(rows[0], await resumenDe(pool, rows[0].id)));
}

// Pide la contraseña de quien cierra (cajero o administrador) para evitar cierres por error.
async function cerrarJornada(req, res) {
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

      return error(
        res,
        409,
        `Hay ${resumen.active} pedido(s) sin terminar. Entrégalos o cancélalos antes de cerrar.`,
      );
    }

    const cerrada = await client.query(
      'update jornadas set cerrada_en = now(), cerrada_por = $2, cerrada_por_nombre = $4, resumen = $3 where id = $1 returning *',
      [id, req.rol === ROLES.ADMIN ? 'admin' : 'cajero', JSON.stringify(resumen), nombre],
    );
    await client.query('commit');
    res.json(aJornada(cerrada.rows[0], resumen));
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

async function pedidosDeJornada(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return error(res, 400, 'Id no válido.');

  const { rows } = await pool.query(
    `select id, nombre_cliente, tipo, numero_mesa, estado, metodo_pago, total, creado_en
       from pedidos where jornada_id = $1 order by id`,
    [id],
  );

  res.json(
    rows.map((r) => ({
      id: r.id,
      customerName: r.nombre_cliente,
      type: r.tipo,
      tableNumber: r.numero_mesa,
      status: r.estado,
      paymentMethod: r.metodo_pago,
      total: Number(r.total),
      createdAt: r.creado_en.getTime(),
    })),
  );
}

// Por defecto solo las cerradas (así lo usa la app). Con ?open=1 va primero la que esté abierta, con sus cuentas al momento.
async function listarJornadas(req, res) {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 60, 1), 200);

  const { rows } = await pool.query(
    'select * from jornadas where cerrada_en is not null order by cerrada_en desc limit $1',
    [limit],
  );
  // Los cierres viejos se guardaron sin propinas: se completan con los pedidos de esa jornada.
  const sinPropinas = rows.filter((j) => j.resumen?.tips === undefined).map((j) => j.id);

  const extra = sinPropinas.length
    ? (
        await pool.query(
          `select jornada_id, metodo_pago, sum(propina) as propinas, sum(inc) as inc
       from pedidos where estado = 'ENTREGADO' and jornada_id = any($1::int[]) group by jornada_id, metodo_pago`,
          [sinPropinas],
        )
      ).rows
    : [];

  const completar = (j) => {
    const resumen = j.resumen || {};
    if (resumen.tips !== undefined) return resumen;
    const suyas = extra.filter((x) => x.jornada_id === j.id);

    return {
      ...resumen,
      tips: suma(suyas, 'propinas'),
      inc: suma(suyas, 'inc'),
      byMethod: (resumen.byMethod || []).map((m) => {
        const f = suyas.filter((x) => x.metodo_pago === m.method);
        return { ...m, tips: suma(f, 'propinas'), inc: suma(f, 'inc') };
      }),
    };
  };

  const abiertas =
    req.query.open === '1'
      ? (await pool.query('select * from jornadas where cerrada_en is null')).rows
      : [];
  const lista = [];
  for (const j of abiertas) lista.push(aJornada(j, await resumenDe(pool, j.id)));
  res.json([...lista, ...rows.map((j) => aJornada(j, completar(j)))]);
}

module.exports = {
  verEstadoJornada,
  abrirJornada,
  verResumen,
  cerrarJornada,
  pedidosDeJornada,
  listarJornadas,
};
