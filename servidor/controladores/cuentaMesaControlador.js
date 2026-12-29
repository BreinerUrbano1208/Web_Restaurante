// Cuenta de una mesa: agregar pedidos, cobrar y cambiar de mesa.
const pool = require('../config/db');
const { ROLES } = require('../config/roles');
const negocio = require('../modelos/negocio');
const {
  SELECT_PEDIDOS,
  ACTIVOS,
  aPedido,
  prepararLineas,
  quienSoy,
  guardarLineas,
  obtenerPedido,
  EN_COCINA,
} = require('../modelos/pedido');
const push = require('../servicios/avisos');
const { error } = require('../utilidades/respuestas');
const { numeroMesa, METODOS_PAGO } = require('../utilidades/validaciones');

// Pedidos pendientes de pago de una mesa (la cuenta abierta).
async function verCuenta(req, res) {
  const n = numeroMesa(req.params.numero);
  if (!n) return error(res, 400, 'Mesa no válida.');

  const { rows } = await pool.query(
    `${SELECT_PEDIDOS} where p.tipo = 'mesa' and p.numero_mesa = $1 and p.estado = any($2::text[])
      group by p.id order by p.id`,
    [n, ACTIVOS],
  );
  const orders = rows.map(aPedido);
  const cfg = await negocio.leerTodo();
  // Lo que se cobró antes de servir ya no se vuelve a cobrar: los totales son solo de lo que falta por pagar.
  const sub = orders.filter((o) => !o.paid).reduce((s, o) => s + o.total, 0);
  const paidTotal = orders.filter((o) => o.paid).reduce((s, o) => s + o.total, 0);
  const t = negocio.totales(sub, cfg.impuestos);

  const m = await pool.query(
    'select zona, capacidad, propina_sugerida, (select nombre from usuarios u where u.id = mesas.mesero_id) as mesero from mesas where numero = $1',
    [n],
  );
  const info = m.rows[0] || {};

  res.json({
    number: n,
    orders,
    total: t.total,
    subtotal: t.subtotal,
    inc: t.inc,
    paidTotal,
    suggestedTip: info.propina_sugerida === false ? 0 : t.suggestedTip,
    tipRate: t.tipRate,
    zone: info.zona || null,
    capacity: info.capacidad || null,
    waiter: info.mesero || null,
    openedAt: orders.length ? orders[0].createdAt : null,
  });
}

// El cajero carga un pedido a una mesa (ej.: en la mesa 1 pidieron un jugo).
async function agregarPedido(req, res) {
  const n = numeroMesa(req.params.numero);
  if (!n) return error(res, 400, 'Mesa no válida.');
  const b = req.body || {};
  const nota = typeof b.note === 'string' ? b.note.trim() : '';

  if (nota.length > 300)
    return error(res, 400, 'Las observaciones son muy largas (máximo 300 caracteres).');

  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 50) {
    return error(res, 400, 'El pedido no tiene productos.');
  }

  const client = await pool.connect();

  try {
    await client.query('begin');
    const jor = await client.query('select id from jornadas where cerrada_en is null');

    if (!jor.rowCount) {
      await client.query('rollback');
      return error(res, 409, 'Primero abre la jornada.');
    }

    const m = await client.query(
      'select (select nombre from usuarios u where u.id = mesas.mesero_id) as mesero from mesas where numero = $1 and activa = true',
      [n],
    );

    if (!m.rowCount) {
      await client.query('rollback');
      return error(res, 409, 'Esa mesa no existe o está desactivada.');
    }

    const prep = await prepararLineas(client, b.items, { notaBasta: true });

    if (prep.fallo) {
      await client.query('rollback');
      return error(res, prep.fallo[0], prep.fallo[1]);
    }

    const total = prep.total;
    // Queda registrado quién tomó el pedido (mesero o cajero).
    const yo = await quienSoy(client, req);

    const ped = await client.query(
      `insert into pedidos (nombre_cliente, celular, tipo, numero_mesa, observaciones, total, estado, metodo_pago, jornada_id,
                            tomado_por_nombre, tomado_por_rol, mesero_nombre)
       values ($1,'','mesa',$2,$3,$4,'RECIBIDO','EFECTIVO',$5,$6,$7,$8) returning id`,
      [`Mesa ${n}`, n, nota, total, jor.rows[0].id, yo.nombre, yo.rol, m.rows[0].mesero],
    );
    await guardarLineas(client, ped.rows[0].id, prep.lineas);
    await client.query('commit');
    res.status(201).json(await obtenerPedido(ped.rows[0].id));

    push.avisarRoles([ROLES.COCINA], {
      titulo: 'Nuevo pedido en cocina',
      texto: `#${ped.rows[0].id} Mesa ${n}`,
      datos: { tipo: 'nuevo', pedidoId: ped.rows[0].id },
    });
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// Lee el método de pago y las observaciones que mandan al cobrar una mesa.
function datosCobroMesa(req, res) {
  const metodo = String(req.body?.paymentMethod || '').toUpperCase();

  if (!METODOS_PAGO.includes(metodo)) {
    error(res, 400, 'Elige un método de pago válido.');
    return null;
  }

  // Observaciones del cobro (opcional): se suman a las del primer pedido cobrado y se ven en el historial.
  const obs = typeof req.body?.note === 'string' ? req.body.note.trim() : '';

  if (obs.length > 200) {
    error(res, 400, 'Las observaciones son muy largas (máximo 200 caracteres).');
    return null;
  }

  return { metodo, obs };
}

// Facturar: el cliente pagó. Todos los pedidos de la mesa pasan a ENTREGADO y la mesa queda libre.
// Lo que ya se cobró antes de servir no se vuelve a cobrar: conserva su pago y solo se cierra.
async function facturar(req, res) {
  const n = numeroMesa(req.params.numero);
  if (!n) return error(res, 400, 'Mesa no válida.');
  const d = datosCobroMesa(req, res);
  if (!d) return;
  const { metodo, obs } = d;
  const cfg = await negocio.leerTodo();

  const cuenta = await pool.query(
    `select coalesce(sum(total) filter (where not pagado), 0) as sub from pedidos
      where tipo = 'mesa' and numero_mesa = $1 and estado = any($2::text[])`,
    [n, ACTIVOS],
  );
  const t = negocio.totales(cuenta.rows[0].sub, cfg.impuestos);
  // Propina voluntaria: la decide el cliente. Nunca más del 10 % del subtotal.
  let propina = req.body?.tip === undefined ? 0 : Number(req.body.tip);
  if (!Number.isFinite(propina) || propina < 0) return error(res, 400, 'La propina no es válida.');

  if (propina > Math.round(t.subtotal * 10) / 100)
    return error(res, 400, 'La propina voluntaria no puede superar el 10 % de la cuenta.');

  propina = Math.round(propina * 100) / 100;
  const yo = await quienSoy(pool, req);
  const cliente = await pool.connect();

  try {
    await cliente.query('begin');

    const porPagar = await cliente.query(
      `select id from pedidos where tipo = 'mesa' and numero_mesa = $1 and estado = any($2::text[]) and not pagado
        order by id for update`,
      [n, ACTIVOS],
    );

    const r = await cliente.query(
      `update pedidos set estado = 'ENTREGADO', actualizado_en = now(), servido_en = coalesce(servido_en, now()),
              metodo_pago = case when pagado then metodo_pago else $3 end,
              pagado_en = case when pagado then pagado_en else now() end,
              cobrado_por_nombre = case when pagado then cobrado_por_nombre else $4 end,
              cobrado_por_rol = case when pagado then cobrado_por_rol else $5 end,
              pagado = true
        where tipo = 'mesa' and numero_mesa = $1 and estado = any($2::text[])
        returning id, total`,
      [n, ACTIVOS, metodo, yo.nombre, yo.rol],
    );

    if (!r.rowCount) {
      await cliente.query('rollback');
      return error(res, 409, 'Esta mesa no tiene pedidos por facturar.');
    }

    // El impuesto y la propina de lo cobrado ahora se guardan en el primer pedido que se cobró ahora.
    // Si todo ya estaba pagado, solo se cierra la mesa (las observaciones van en su primer pedido).
    const primero = porPagar.rowCount ? porPagar.rows[0].id : r.rows[0].id;

    await cliente.query(
      `update pedidos set propina = coalesce($2::numeric, propina), inc = coalesce($3::numeric, inc),
              observaciones = case when $4 = '' then observaciones else concat_ws(' · ', nullif(observaciones, ''), 'Al cobrar: ' || $4) end
        where id = $1`,
      [primero, porPagar.rowCount ? propina : null, porPagar.rowCount ? t.inc : null, obs],
    );

    await cliente.query(
      "update llamados set estado = 'ATENDIDO', atendido_en = now() where numero_mesa = $1 and estado = 'PENDIENTE'",
      [n],
    );
    await cliente.query('commit');
    const cobrado = porPagar.rowCount ? propina : 0;

    res.json({
      billed: r.rowCount,
      subtotal: t.subtotal,
      inc: t.inc,
      tip: cobrado,
      total: Math.round((t.total + cobrado) * 100) / 100,
      paymentMethod: metodo,
    });
  } catch (e) {
    await cliente.query('rollback').catch(() => {});
    throw e;
  } finally {
    cliente.release();
  }
}

// Cobrar antes de servir: la mesa paga lo que pidió, pero los pedidos siguen en cocina y la mesa sigue abierta.
// Quedan pagados; cuando ya se sirvió, «Liberar mesa» (facturar) solo la cierra sin volver a cobrar.
async function cobrarAntesDeServir(req, res) {
  const n = numeroMesa(req.params.numero);
  if (!n) return error(res, 400, 'Mesa no válida.');
  const d = datosCobroMesa(req, res);
  if (!d) return;
  const { metodo, obs } = d;
  const cfg = await negocio.leerTodo();
  const yo = await quienSoy(pool, req);
  const cliente = await pool.connect();

  try {
    await cliente.query('begin');

    const r = await cliente.query(
      `update pedidos set pagado = true, pagado_en = now(), metodo_pago = $3, actualizado_en = now(),
              cobrado_por_nombre = $4, cobrado_por_rol = $5
        where tipo = 'mesa' and numero_mesa = $1 and estado = any($2::text[]) and not pagado
        returning id, total`,
      [n, ACTIVOS, metodo, yo.nombre, yo.rol],
    );

    if (!r.rowCount) {
      await cliente.query('rollback');
      return error(res, 409, 'Esta mesa no tiene nada por cobrar.');
    }

    const ids = r.rows.map((x) => x.id).sort((a, b) => a - b);

    const t = negocio.totales(
      r.rows.reduce((s, x) => s + Number(x.total), 0),
      cfg.impuestos,
    );

    await cliente.query(
      `update pedidos set inc = $2,
              observaciones = case when $3 = '' then observaciones else concat_ws(' · ', nullif(observaciones, ''), 'Al cobrar: ' || $3) end
        where id = $1`,
      [ids[0], t.inc, obs],
    );
    await cliente.query('commit');

    res.json({
      billed: r.rowCount,
      subtotal: t.subtotal,
      inc: t.inc,
      tip: 0,
      total: t.total,
      paymentMethod: metodo,
    });
  } catch (e) {
    await cliente.query('rollback').catch(() => {});
    throw e;
  } finally {
    cliente.release();
  }
}

// Pasa todo lo que tiene abierto una mesa (pedidos y llamados) a otra mesa que esté libre.
// Body: { tableNumber }
async function cambiarDeMesa(req, res) {
  const de = numeroMesa(req.params.numero);
  const a = numeroMesa(req.body?.tableNumber);
  if (!de || !a) return error(res, 400, 'Mesa no válida.');
  if (de === a) return error(res, 400, 'El pedido ya está en esa mesa.');

  const client = await pool.connect();

  try {
    await client.query('begin');

    const fallar = async (codigo, texto) => {
      await client.query('rollback');
      return error(res, codigo, texto);
    };

    // Se bloquean las dos mesas (siempre en el mismo orden) para que dos cambios a la vez no se crucen.
    const m = await client.query(
      'select numero, activa from mesas where numero = any($1::int[]) order by numero for update',
      [[de, a]],
    );

    if (!m.rows.some((x) => x.numero === a && x.activa))
      return await fallar(409, 'Esa mesa no está registrada o no está activa.');

    const ocupada = await client.query(
      "select 1 from pedidos where tipo = 'mesa' and numero_mesa = $1 and estado = any($2::text[]) limit 1",
      [a, ACTIVOS],
    );

    if (ocupada.rowCount)
      return await fallar(409, `La mesa ${a} está ocupada. Elige una mesa libre.`);

    const r = await client.query(
      `update pedidos set numero_mesa = $2, actualizado_en = now()
        where tipo = 'mesa' and numero_mesa = $1 and estado = any($3::text[]) returning id, estado`,
      [de, a, ACTIVOS],
    );
    if (!r.rowCount) return await fallar(409, `La mesa ${de} no tiene pedidos para pasar.`);

    // Los llamados también se pasan; si la otra mesa ya tenía uno igual, no se repite.
    await client.query(
      `update llamados l set estado = 'ATENDIDO', atendido_en = now()
        where numero_mesa = $1 and estado = 'PENDIENTE'
          and exists (select 1 from llamados x where x.numero_mesa = $2 and x.tipo = l.tipo and x.estado = 'PENDIENTE')`,
      [de, a],
    );

    await client.query(
      "update llamados set numero_mesa = $2 where numero_mesa = $1 and estado = 'PENDIENTE'",
      [de, a],
    );
    await client.query('commit');
    res.json({ from: de, to: a, moved: r.rowCount });

    if (r.rows.some((x) => EN_COCINA.includes(x.estado))) {
      push.avisarRoles([ROLES.COCINA], {
        titulo: 'Cambio de mesa',
        texto: `Lo de la mesa ${de} ahora es de la mesa ${a}`,
        datos: { tipo: 'nuevo', pedidoId: r.rows[0].id },
      });
    }
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

module.exports = {
  verCuenta,
  agregarPedido,
  facturar,
  cobrarAntesDeServir,
  cambiarDeMesa,
};
