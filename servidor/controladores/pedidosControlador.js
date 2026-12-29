// Pedidos: lo que hacen cocina, caja y administración.
const pool = require('../config/db');
const { ROLES } = require('../config/roles');
const {
  ACTIVOS,
  CERRADOS,
  puedeVer,
  EN_COCINA,
  SELECT_PEDIDOS,
  aPedido,
  obtenerPedido,
  TRANSICIONES,
  TZ,
  quienSoy,
} = require('../modelos/pedido');
const push = require('../servicios/avisos');
const { avisarCambio } = require('../servicios/avisosPedido');
const { error } = require('../utilidades/respuestas');
const { parseId, celularColombiano, METODOS_PAGO } = require('../utilidades/validaciones');

// Lista (por defecto, pedidos activos). Filtros: ?status=RECIBIDO  ?table=5
async function listarPedidos(req, res) {
  const where = [];
  const params = [];

  if (req.query.status) {
    const estado = String(req.query.status).toUpperCase();
    if (![...ACTIVOS, ...CERRADOS].includes(estado)) return error(res, 400, 'Estado no válido.');

    if (!puedeVer(req.rol, estado))
      return error(res, 403, 'No tienes permiso para ver estos pedidos.');

    params.push(estado);
    where.push(`p.estado = $${params.length}`);

    if ((req.rol === ROLES.CAJERO || req.rol === ROLES.MESERO) && CERRADOS.includes(estado)) {
      where.push('p.jornada_id = (select id from jornadas where cerrada_en is null)');
    }
  } else {
    params.push(req.rol === ROLES.COCINA ? EN_COCINA : ACTIVOS);
    where.push(`p.estado = any($${params.length}::text[])`);
  }

  if (req.query.table !== undefined && req.query.table !== '') {
    const mesa = parseId(req.query.table);
    if (!mesa) return error(res, 400, 'Número de mesa no válido.');
    params.push(mesa);
    where.push(`p.numero_mesa = $${params.length}`);
  }

  const { rows } = await pool.query(
    `${SELECT_PEDIDOS} where ${where.join(' and ')} group by p.id order by p.creado_en asc, p.id asc limit 200`,
    params,
  );
  res.json(rows.map(aPedido));
}

// Lo mínimo para los sonidos de la web: pedidos activos y los cancelados hace poco. Va antes de /orders/:id.
async function novedades(req, res) {
  const { rows } = await pool.query(
    `select id, tipo, estado, tomado_por_rol from pedidos
      where estado = any($1::text[]) or (estado = 'CANCELADO' and actualizado_en > now() - interval '5 minutes')
      order by id`,
    [ACTIVOS],
  );

  res.json(
    rows.map((r) => ({
      id: r.id,
      type: r.tipo,
      status: r.estado,
      takenByRole: r.tomado_por_rol || null,
    })),
  );
}

async function verPedido(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const pedido = await obtenerPedido(id);
  if (!pedido) return error(res, 404, 'Pedido no encontrado.');

  if (!puedeVer(req.rol, pedido.status))
    return error(res, 403, 'No tienes permiso para ver este pedido.');

  res.json(pedido);
}

// Avanza el estado: RECIBIDO -> EN_PREPARACION -> LISTO -> ENTREGADO
async function avanzarEstado(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const destino = String(req.body?.status || '').toUpperCase();
  if (destino === 'CANCELADO') return error(res, 400, 'Para cancelar usa la opción cancelar.');
  const regla = TRANSICIONES[destino];
  if (!regla) return error(res, 400, 'Estado no válido. Usa EN_PREPARACION, LISTO o ENTREGADO.');
  if (!regla.roles.includes(req.rol)) return error(res, 403, 'No tienes permiso para esta acción.');
  let previo = regla.previo;

  // Los domicilios no pasan de LISTO a ENTREGADO: primero salen con "Salir pedido" (EN_CAMINO).
  if (destino === 'ENTREGADO') {
    const t = await pool.query('select tipo, estado from pedidos where id = $1', [id]);

    if (t.rowCount && t.rows[0].tipo === 'domicilio') {
      if (t.rows[0].estado === 'LISTO')
        return error(
          res,
          409,
          'Primero registra la salida del domicilio con los datos del repartidor.',
        );

      previo = 'EN_CAMINO';
    }
  }

  // Los pedidos de mesa se cierran con "Facturar", no con "Entregado".
  // Recoger y domicilio solo se entregan cuando caja ya confirmó el pago.
  const r = await pool.query(
    `update pedidos set estado = $1, actualizado_en = now(),
            en_plancha_en = case when $1 = 'EN_PREPARACION' then now() else en_plancha_en end
      where id = $2 and estado = $3 and not (tipo = 'mesa' and $1 = 'ENTREGADO')
        and ($1 <> 'ENTREGADO' or pagado) returning id`,
    [destino, id, previo],
  );

  if (!r.rowCount) {
    const actual = await pool.query('select estado, tipo, pagado from pedidos where id = $1', [id]);
    if (!actual.rowCount) return error(res, 404, 'Pedido no encontrado.');

    if (actual.rows[0].tipo === 'mesa' && destino === 'ENTREGADO') {
      return error(res, 409, 'Los pedidos de mesa se cierran con Facturar desde la pestaña Mesas.');
    }

    if (destino === 'ENTREGADO' && actual.rows[0].estado === previo && !actual.rows[0].pagado) {
      return error(res, 409, 'Falta que caja confirme el pago antes de entregar el pedido.');
    }

    return error(
      res,
      409,
      `El pedido está en estado ${actual.rows[0].estado}; no se puede pasar a ${destino}.`,
    );
  }

  const actualizado = await obtenerPedido(id);
  res.json(actualizado);
  await avisarCambio(id, destino);
}

const TRANSFERENCIAS = ['NEQUI', 'DAVIPLATA', 'BREB'];

const horaLocal = (d) =>
  new Intl.DateTimeFormat('es-CO', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: TZ,
  }).format(d);

// Salir pedido (domicilio): LISTO -> EN_CAMINO. Guarda el repartidor y la hora de salida y avisa al cliente.
// No hace falta que el repartidor esté registrado: basta su nombre o código. El celular es opcional.
// collect: 'cliente' = ya pagó por transferencia (queda pagado); deliveryFee (opcional, con collect) se guarda aparte y no suma a ventas;
//          'domiciliario' = él paga a caja el total del pedido, sin el domicilio. Con paymentMethod, ya pagó;
//          sin paymentMethod, queda por cobrar hasta que entregue el dinero.
// Si sale ya pagado, el pedido queda finalizado (ENTREGADO) y pasa al historial. Sin collect (app Android) sale EN_CAMINO como siempre.
// Body: { courier: "R-07" o "Carlos", phone?, collect?, paymentMethod?, deliveryFee?, departureTime?: ISO (por defecto, ahora) }
async function despachar(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const q = typeof req.body?.courier === 'string' ? req.body.courier.trim() : '';
  if (!q) return error(res, 400, 'Escribe el nombre o el código del domiciliario.');

  if (q.length > 60)
    return error(res, 400, 'El nombre del domiciliario es muy largo (máximo 60 letras).');

  const escrito = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  const celular = escrito ? celularColombiano(escrito) : '';

  if (celular === null)
    return error(
      res,
      400,
      'Escribe un celular colombiano válido (10 números, empieza por 3) o déjalo vacío.',
    );

  const cobro = req.body?.collect ?? null;

  if (cobro !== null && !['cliente', 'domiciliario'].includes(cobro))
    return error(res, 400, 'Elige si el cliente ya pagó o si se le cobra al domiciliario.');

  const pagoCliente = cobro === 'cliente';
  const metodo = cobro ? String(req.body?.paymentMethod || '').toUpperCase() : '';

  if (pagoCliente && !TRANSFERENCIAS.includes(metodo))
    return error(res, 400, 'Elige por dónde hizo la transferencia el cliente.');

  if (cobro === 'domiciliario' && metodo && !METODOS_PAGO.includes(metodo))
    return error(res, 400, 'Elige cómo pagó el domiciliario.');

  const yaPago = pagoCliente || !!metodo;
  const envio = cobro ? Number(req.body?.deliveryFee ?? 0) : 0;

  if (!Number.isFinite(envio) || envio < 0 || envio > 1000000)
    return error(res, 400, 'El valor del domicilio no es válido.');

  let salida = new Date();

  if (
    req.body?.departureTime !== undefined &&
    req.body.departureTime !== null &&
    req.body.departureTime !== ''
  ) {
    salida = new Date(req.body.departureTime);
    const ahora = Date.now();

    if (
      Number.isNaN(salida.getTime()) ||
      salida.getTime() < ahora - 12 * 3600e3 ||
      salida.getTime() > ahora + 10 * 60e3
    ) {
      return error(res, 400, 'La hora de salida no es válida.');
    }
  }

  // Si coincide con uno registrado (código o nombre completo) se usan sus datos; si no, sale con lo que se escribió.
  const { rows } = await pool.query(
    `select * from repartidores where activo and (upper(codigo) = upper($1) or upper(nombre) = upper($1))
      order by (upper(codigo) = upper($1)) desc limit 2`,
    [q],
  );
  const porCodigo = rows[0]?.codigo.toUpperCase() === q.toUpperCase();
  const reg = porCodigo || rows.length === 1 ? rows[0] : null;

  const rp = {
    id: reg?.id ?? null,
    codigo: reg?.codigo ?? '',
    nombre: reg?.nombre ?? q,
    telefono: celular || reg?.telefono || '',
  };

  // Si ya pagaron (cliente o domiciliario), queda confirmado en el mismo paso. Si caja ya lo había confirmado, ese pago no se cambia.
  const datos = [id, rp.id, rp.codigo, rp.nombre, rp.telefono, salida];
  let pago = '';

  const estado = yaPago
    ? "'ENTREGADO'"
    : cobro
      ? "case when pagado then 'ENTREGADO' else 'EN_CAMINO' end"
      : "'EN_CAMINO'";

  if (yaPago) {
    const yo = await quienSoy(pool, req);
    datos.push(metodo, yo.nombre, yo.rol);

    pago = `, pagado = true, pagado_en = coalesce(pagado_en, now()),
            metodo_pago = case when pagado then metodo_pago else $7 end,
            cobrado_por_nombre = case when pagado then cobrado_por_nombre else $8 end,
            cobrado_por_rol = case when pagado then cobrado_por_rol else $9 end`;
  }

  // El valor del domicilio se guarda aparte (no suma a las ventas), haya pagado o no.
  if (envio > 0) {
    datos.push(envio);
    pago += `, valor_domicilio = $${datos.length}`;
  }

  const r = await pool
    .query(
      `update pedidos set estado = ${estado}, repartidor_id = $2, repartidor_codigo = $3, repartidor_nombre = $4,
            repartidor_telefono = $5, salida_en = $6, actualizado_en = now()${pago}
      where id = $1 and tipo = 'domicilio' and estado = 'LISTO' returning usuario_id`,
      datos,
    )
    .catch((e) => {
      if (e.code === '42703') return null;
      throw e;
    });

  if (!r)
    return error(
      res,
      503,
      'Todavía no se puede guardar el valor del domicilio: falta aplicar la migración 014 en la base de datos.',
    );

  if (!r.rowCount) {
    const a = await pool.query('select tipo, estado from pedidos where id = $1', [id]);
    if (!a.rowCount) return error(res, 404, 'Pedido no encontrado.');

    if (a.rows[0].tipo !== 'domicilio')
      return error(res, 400, 'Solo los domicilios llevan repartidor.');

    const e = a.rows[0].estado;

    return error(
      res,
      409,
      e === 'EN_CAMINO' || e === 'ENTREGADO'
        ? 'Este domicilio ya salió.'
        : ['RECIBIDO', 'EN_PREPARACION'].includes(e)
          ? 'El pedido todavía no está listo.'
          : `El pedido está en estado ${e}; no puede salir.`,
    );
  }

  const pedido = await obtenerPedido(id);
  res.json(pedido);

  push.avisarUsuario(r.rows[0].usuario_id, {
    titulo: 'Tu domicilio ya salió',
    texto: `${rp.nombre}${rp.codigo ? ` (${rp.codigo})` : ''} lleva tu pedido #${id}. Salió a las ${horaLocal(salida)}.`,
    datos: {
      tipo: 'estado',
      pedidoId: id,
      estado: 'EN_CAMINO',
      courierName: rp.nombre,
      courierCode: rp.codigo,
      courierPhone: rp.telefono,
      departedAt: salida.getTime(),
    },
  });
}

// Confirmar el pago (solo caja o administrador). Recoger y domicilio no se entregan sin esto.
// Body: { paymentMethod?: 'EFECTIVO' | ... } (si cambia la forma de pago al cobrar).
async function confirmarPago(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  let metodo = null;

  if (req.body?.paymentMethod !== undefined && req.body.paymentMethod !== null) {
    metodo = String(req.body.paymentMethod).toUpperCase();
    if (!METODOS_PAGO.includes(metodo)) return error(res, 400, 'Elige un método de pago válido.');
  }

  const yo = await quienSoy(pool, req);

  const r = await pool.query(
    `update pedidos set pagado = true, pagado_en = now(), metodo_pago = coalesce($2, metodo_pago),
            cobrado_por_nombre = $3, cobrado_por_rol = $4, actualizado_en = now()
      where id = $1 and tipo <> 'mesa' and estado <> 'CANCELADO' and not pagado returning id`,
    [id, metodo, yo.nombre, yo.rol],
  );

  if (!r.rowCount) {
    const a = await pool.query('select tipo, estado, pagado from pedidos where id = $1', [id]);
    if (!a.rowCount) return error(res, 404, 'Pedido no encontrado.');

    if (a.rows[0].tipo === 'mesa')
      return error(res, 409, 'Las mesas se cobran con "Cobrar" en la cuenta de la mesa.');

    if (a.rows[0].estado === 'CANCELADO')
      return error(res, 409, 'Un pedido cancelado no se cobra.');

    return error(res, 409, 'Este pedido ya estaba pagado.');
  }

  res.json(await obtenerPedido(id));
}

// "Ya lo serví": el mesero llevó el pedido a la mesa. La cuenta sigue abierta hasta cobrar.
async function marcarServido(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');

  const r = await pool.query(
    `update pedidos set servido_en = now(), actualizado_en = now()
      where id = $1 and tipo = 'mesa' and estado = 'LISTO' and servido_en is null returning id, usuario_id`,
    [id],
  );
  if (!r.rowCount) return error(res, 409, 'Este pedido no está listo para servir o ya se sirvió.');
  res.json(await obtenerPedido(id));

  push.avisarUsuario(r.rows[0].usuario_id, {
    titulo: 'Ya lo llevamos',
    texto: `Tu pedido #${id} va hacia tu mesa.`,
    datos: { tipo: 'estado', pedidoId: id, estado: 'LISTO' },
  });
}

async function cancelarPedido(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const motivo = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

  if (motivo.length > 200)
    return error(res, 400, 'El motivo es muy largo (máximo 200 caracteres).');

  const r = await pool.query(
    `update pedidos set estado = 'CANCELADO', motivo_cancelacion = $2, actualizado_en = now()
      where id = $1 and estado = any($3::text[]) returning id`,
    [id, motivo || null, EN_COCINA],
  );

  if (!r.rowCount) {
    const actual = await pool.query('select estado from pedidos where id = $1', [id]);
    if (!actual.rowCount) return error(res, 404, 'Pedido no encontrado.');
    const estado = actual.rows[0].estado;

    return error(
      res,
      409,
      estado === 'ENTREGADO'
        ? 'Un pedido entregado ya no se puede cancelar.'
        : estado === 'EN_CAMINO'
          ? 'El domicilio ya salió; no se puede cancelar.'
          : 'Este pedido ya estaba cancelado.',
    );
  }

  res.json(await obtenerPedido(id));
  await avisarCambio(id, 'CANCELADO');
}

// Cambia la mesa de un pedido activo. La mesa nueva debe estar registrada y activa.
async function cambiarMesaDelPedido(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const mesa = Number(req.body?.tableNumber);

  if (!Number.isInteger(mesa) || mesa < 1 || mesa > 200)
    return error(res, 400, 'Escribe un número de mesa válido.');

  const m = await pool.query('select 1 from mesas where numero = $1 and activa = true', [mesa]);
  if (!m.rowCount) return error(res, 409, 'Esa mesa no está registrada o no está activa.');

  const r = await pool.query(
    `update pedidos set numero_mesa = $2, actualizado_en = now()
      where id = $1 and tipo = 'mesa' and estado = any($3::text[]) returning id`,
    [id, mesa, ACTIVOS],
  );

  if (!r.rowCount) {
    const p = await pool.query('select tipo, estado from pedidos where id = $1', [id]);
    if (!p.rowCount) return error(res, 404, 'Pedido no encontrado.');
    if (p.rows[0].tipo !== 'mesa') return error(res, 409, 'Este pedido no es para mesa.');
    return error(res, 409, 'Solo se puede cambiar la mesa de un pedido activo.');
  }

  res.json(await obtenerPedido(id));
}

// Corrige el método de pago (no se procesa ningún pago real, solo se registra).
async function corregirMetodoPago(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const metodo = String(req.body?.paymentMethod || '').toUpperCase();
  if (!METODOS_PAGO.includes(metodo)) return error(res, 400, 'Elige un método de pago válido.');

  const r = await pool.query(
    `update pedidos set metodo_pago = $2, actualizado_en = now()
      where id = $1 and estado <> 'CANCELADO' returning id`,
    [id, metodo],
  );

  if (!r.rowCount) {
    const p = await pool.query('select 1 from pedidos where id = $1', [id]);

    return p.rowCount
      ? error(res, 409, 'Un pedido cancelado no se modifica.')
      : error(res, 404, 'Pedido no encontrado.');
  }

  res.json(await obtenerPedido(id));
}

module.exports = {
  listarPedidos,
  novedades,
  verPedido,
  avanzarEstado,
  despachar,
  confirmarPago,
  marcarServido,
  cancelarPedido,
  cambiarMesaDelPedido,
  corregirMetodoPago,
};
