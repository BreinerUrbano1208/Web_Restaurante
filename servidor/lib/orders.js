const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('./db');
const { METODOS_PAGO, celularColombiano, error, asyncH, limitador } = require('./helpers');
const { personal, soloAdmin, cajeroAdmin, salon, soloCliente, ROLES } = require('./auth');
const negocio = require('./negocio');
const push = require('./push');
const { revisarEleccion, revisarAdiciones, ADICION } = require('./opciones');

const router = express.Router();

const TZ = process.env.TZ_LOCAL || 'America/Bogota';
// EN_CAMINO solo existe en domicilios. Cocina no lo ve y ya no se puede cancelar.
const EN_COCINA = ['RECIBIDO', 'EN_PREPARACION', 'LISTO'];
const ACTIVOS = [...EN_COCINA, 'EN_CAMINO'];
const CERRADOS = ['ENTREGADO', 'CANCELADO'];

// Cada estado solo puede avanzar al siguiente. destino -> { previo requerido, roles que pueden hacerlo }
const TRANSICIONES = {
  EN_PREPARACION: { previo: 'RECIBIDO', roles: [ROLES.COCINA, ROLES.CAJERO, ROLES.ADMIN] },
  LISTO: { previo: 'EN_PREPARACION', roles: [ROLES.COCINA, ROLES.CAJERO, ROLES.ADMIN] },
  ENTREGADO: { previo: 'LISTO', roles: [ROLES.CAJERO, ROLES.ADMIN, ROLES.MESERO] },
};

const limitePedidos = limitador(40, 10 * 60 * 1000, 'Demasiados pedidos seguidos. Espera unos minutos.');

// ---------- Ayudas ----------
const SELECT_PEDIDOS = `
  select p.*,
         coalesce(
           json_agg(json_build_object('lineId', d.id, 'productId', d.producto_id, 'name', d.nombre_producto,
                                      'price', d.precio_unitario, 'quantity', d.cantidad,
                                      'custom', d.personalizacion,
                                      'category', (select x.categoria from productos x where x.id = d.producto_id)) order by d.id)
             filter (where d.id is not null),
           '[]'::json) as items
    from pedidos p
    left join detalle_pedido d on d.pedido_id = p.id`;

const aRepartidorPedido = (r) => ({
  code: r.repartidor_codigo,
  name: r.repartidor_nombre,
  phone: r.repartidor_telefono,
  departedAt: r.salida_en ? r.salida_en.getTime() : null,
});

const aPedido = (r) => ({
  id: r.id,
  customerName: r.nombre_cliente,
  phone: r.celular,
  type: r.tipo,
  address: r.direccion,
  neighborhood: r.barrio,
  tableNumber: r.numero_mesa,
  note: r.observaciones,
  paymentMethod: r.metodo_pago,
  status: r.estado,
  total: Number(r.total),
  cancelReason: r.motivo_cancelacion,
  courier: r.repartidor_nombre ? aRepartidorPedido(r) : null,
  servedAt: r.servido_en ? r.servido_en.getTime() : null,
  prepStartedAt: r.en_plancha_en ? r.en_plancha_en.getTime() : null,
  tip: Number(r.propina || 0),
  inc: Number(r.inc || 0),
  deliveryFee: Number(r.valor_domicilio || 0),
  paid: !!r.pagado,
  paidAt: r.pagado_en ? r.pagado_en.getTime() : null,
  paidBy: r.cobrado_por_nombre ? { name: r.cobrado_por_nombre, role: r.cobrado_por_rol } : null,
  takenBy: r.tomado_por_nombre ? { name: r.tomado_por_nombre, role: r.tomado_por_rol } : null,
  waiter: r.mesero_nombre || null,
  location: r.lat !== null && r.lat !== undefined && r.lng !== null ? { lat: Number(r.lat), lng: Number(r.lng) } : null,
  createdAt: r.creado_en.getTime(),
  updatedAt: r.actualizado_en.getTime(),
  items: r.items.map((i) => ({
    lineId: i.lineId,
    productId: i.productId,
    name: i.name,
    price: Number(i.price),
    quantity: i.quantity,
    category: i.category || null,
    custom: i.custom && ((i.custom.remove || []).length || (i.custom.choices || []).length || i.custom.note) ? i.custom : null,
  })),
});

// Nombre y rol de quien hace la acción (para "Tomó el pedido" y "Cobró").
const NOMBRE_ROL = { admin: 'Administrador', cajero: 'Caja', mesero: 'Mesero', cocina: 'Cocina' };
async function quienSoy(db, req) {
  if (req.uid) {
    const { rows } = await db.query('select nombre from usuarios where id = $1', [req.uid]);
    if (rows.length) return { nombre: rows[0].nombre, rol: req.rol };
  }
  return { nombre: NOMBRE_ROL[req.rol] || req.rol, rol: req.rol };
}

// Lee los productos pedidos y arma cada línea con su personalización y su precio (siempre desde la base).
// items: [{ productId, quantity, remove?: [..], choices?: [{ group, option }] }]
async function catalogoAdiciones(db) {
  const { rows } = await db.query("select titulo, precio from productos where disponible = true and categoria ~* 'adici|extra'");
  return rows;
}

async function prepararLineas(db, items, reglas) {
  if (!Array.isArray(items) || !items.length || items.length > 50) return { fallo: [400, 'El pedido no tiene productos.'] };
  for (const it of items) {
    const pid = Number(it?.productId);
    const qty = Number(it?.quantity);
    if (!Number.isInteger(pid) || !Number.isInteger(qty) || qty < 1 || qty > 99) return { fallo: [400, 'Hay un producto o cantidad no válida.'] };
  }
  const ids = [...new Set(items.map((it) => Number(it.productId)))];
  const { rows: prods } = await db.query(
    'select id, titulo, descripcion, precio, opciones from productos where id = any($1::int[]) and disponible = true', [ids]);
  if (prods.length !== ids.length) return { fallo: [409, 'Algún producto ya no está disponible. Actualiza el menú.'] };

  const conAdiciones = items.some((it) => Array.isArray(it.choices) && it.choices.some((c) => c?.group === ADICION));
  const adiciones = conAdiciones ? await catalogoAdiciones(db) : [];
  const porClave = new Map();
  for (const it of items) {
    const p = prods.find((x) => x.id === Number(it.productId));
    const e = revisarEleccion(p, it, { ...reglas, adiciones });
    if (e.fallo) return { fallo: [400, e.fallo] };
    const previa = porClave.get(e.clave);
    if (previa) { previa.cantidad = Math.min(99, previa.cantidad + Number(it.quantity)); continue; }
    porClave.set(e.clave, {
      id: p.id, nombre: p.titulo, cantidad: Number(it.quantity),
      precio: Math.round(Number(p.precio) * 100 + e.extra * 100) / 100,
      personalizacion: e.remove.length || e.choices.length || e.note
        ? { remove: e.remove, choices: e.choices, ...(e.note ? { note: e.note } : {}) } : null,
    });
  }
  const lineas = [...porClave.values()];
  const centavos = lineas.reduce((s, l) => s + Math.round(l.precio * 100) * l.cantidad, 0);
  return { lineas, total: centavos / 100 };
}

async function guardarLineas(db, pedidoId, lineas) {
  for (const l of lineas) {
    await db.query(
      `insert into detalle_pedido (pedido_id, producto_id, nombre_producto, cantidad, precio_unitario, personalizacion)
       values ($1, $2, $3, $4, $5, $6)`,
      [pedidoId, l.id, l.nombre, l.cantidad, l.precio, l.personalizacion ? JSON.stringify(l.personalizacion) : null]);
  }
}

const parseId = (valor) => {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// Avisa al cliente dueño del pedido; si cocina lo dejó LISTO, también avisa al cajero.
async function avisarCambio(id, estado) {
  try {
    const { rows } = await pool.query('select usuario_id, tipo, numero_mesa from pedidos where id = $1', [id]);
    if (!rows.length) return;
    push.avisarEstadoCliente(rows[0].usuario_id, id, estado);
    if (estado === 'LISTO') {
      const donde = rows[0].tipo === 'mesa' ? `Mesa ${rows[0].numero_mesa}` : rows[0].tipo;
      push.avisarRoles([ROLES.CAJERO, ROLES.MESERO], { titulo: 'Pedido listo', texto: `#${id} (${donde}) está listo`, datos: { tipo: 'listo', pedidoId: id } });
    }
  } catch (e) { console.error('avisarCambio:', e.message); }
}

async function obtenerPedido(id) {
  const { rows } = await pool.query(`${SELECT_PEDIDOS} where p.id = $1 group by p.id`, [id]);
  return rows.length ? aPedido(rows[0]) : null;
}

// Cocina solo ve pedidos activos. El cajero ve además los entregados/cancelados de la jornada abierta.
// El historial completo es del administrador.
const puedeVer = (rol, estado) => rol === ROLES.ADMIN || rol === ROLES.CAJERO || rol === ROLES.MESERO || EN_COCINA.includes(estado);

// ---------- Cliente: crear pedido y ver su estado (sin contraseña) ----------
// Para pedir hay que tener cuenta (sesión de cliente).
router.post('/orders', soloCliente, limitePedidos, asyncH(async (req, res) => {
  const b = req.body || {};

  const nombre = typeof b.customerName === 'string' ? b.customerName.trim() : '';
  if (nombre.length < 2 || nombre.length > 60) return error(res, 400, 'Escribe tu nombre (entre 2 y 60 letras).');

  const celular = celularColombiano(b.phone);
  if (!celular) return error(res, 400, 'Escribe un celular colombiano válido (10 números, empieza por 3).');

  // El cliente pide para recoger, a domicilio o desde su mesa (estoy en el restaurante).
  if (!['recoger', 'domicilio', 'mesa'].includes(b.type)) {
    return error(res, 400, 'Elige si es para recoger, a domicilio o en tu mesa.');
  }
  let mesa = null;
  if (b.type === 'mesa') {
    mesa = Number(b.tableNumber);
    if (!Number.isInteger(mesa) || mesa < 1 || mesa > 200) return error(res, 400, 'Elige tu mesa.');
  }
  let direccion = null;
  let barrio = null;
  if (b.type === 'domicilio') {
    direccion = typeof b.address === 'string' ? b.address.trim() : '';
    barrio = typeof b.neighborhood === 'string' ? b.neighborhood.trim() : '';
    if (direccion.length < 5 || direccion.length > 120) return error(res, 400, 'Escribe la dirección de entrega (mínimo 5 letras).');
    if (barrio.length < 2 || barrio.length > 80) return error(res, 400, 'Escribe el barrio o conjunto.');
  }
  // Punto marcado en el mapa (opcional). Solo se acepta dentro de Colombia.
  let lat = null;
  let lng = null;
  if (b.type === 'domicilio' && b.location !== undefined && b.location !== null) {
    lat = Number(b.location?.lat);
    lng = Number(b.location?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -5 || lat > 14 || lng < -82 || lng > -66) {
      return error(res, 400, 'La ubicación marcada en el mapa no es válida.');
    }
  }

  const metodo = b.paymentMethod === undefined || b.paymentMethod === null
    ? 'EFECTIVO'
    : String(b.paymentMethod).toUpperCase();
  if (!METODOS_PAGO.includes(metodo)) return error(res, 400, 'Elige un método de pago válido.');

  const nota = typeof b.note === 'string' ? b.note.trim() : '';
  if (nota.length > 300) return error(res, 400, 'Las observaciones son muy largas (máximo 300 caracteres).');
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 50) {
    return error(res, 400, 'El pedido no tiene productos.');
  }

  const client = await pool.connect();
  try {
    await client.query('begin');

    const jor = await client.query('select id from jornadas where cerrada_en is null');
    if (!jor.rowCount) {
      await client.query('rollback');
      return error(res, 409, 'El restaurante está cerrado. Intenta más tarde.');
    }
    const jornadaId = jor.rows[0].id;

    // Lo que el administrador dejó en Configuración: tipos de pedido y horario de la tienda en línea.
    const cfg = await negocio.leerTodo(client);
    if (b.type !== 'mesa') {
      if (cfg.tipos[b.type] === false) {
        await client.query('rollback');
        return error(res, 409, b.type === 'domicilio' ? 'Hoy no estamos recibiendo domicilios.' : 'Hoy no estamos recibiendo pedidos para llevar.');
      }
      if (!negocio.dentroDeHorario(cfg.horario)) {
        await client.query('rollback');
        const h = negocio.textoHorario(cfg);
        return error(res, 409, `Ya no estamos recibiendo pedidos en línea.${h ? ` Horario: ${h}${h.endsWith('.') ? '' : '.'}` : ''}`);
      }
    }

    let meseroNombre = null;
    if (mesa !== null) {
      const m = await client.query(
        'select (select nombre from usuarios u where u.id = mesas.mesero_id) as mesero from mesas where numero = $1 and activa = true', [mesa]);
      if (!m.rowCount) {
        await client.query('rollback');
        return error(res, 409, 'Esa mesa no está disponible. Elige otra.');
      }
      meseroNombre = m.rows[0].mesero;
    }

    // Precio, nombre y opciones salen de la base de datos, nunca de la app.
    const prep = await prepararLineas(client, b.items);
    if (prep.fallo) {
      await client.query('rollback');
      return error(res, prep.fallo[0], prep.fallo[1]);
    }
    const total = prep.total;
    const minimo = Number(cfg.domicilios.minimo) || 0;
    if (b.type === 'domicilio' && minimo > 0 && total < minimo) {
      await client.query('rollback');
      return error(res, 400, `El pedido mínimo para domicilio es $${minimo.toLocaleString('es-CO')}.`);
    }

    const ped = await client.query(
      `insert into pedidos (nombre_cliente, celular, tipo, numero_mesa, direccion, barrio, observaciones, total, estado, metodo_pago,
                            jornada_id, usuario_id, mesero_nombre, lat, lng)
       values ($1,$2,$3,$4,$5,$6,$7,$8,'RECIBIDO',$9,$10,$11,$12,$13,$14) returning id`,
      [nombre, celular, b.type, mesa, direccion, barrio, nota, total, metodo, jornadaId, req.uid, meseroNombre, lat, lng]);
    const pedidoId = ped.rows[0].id;
    await guardarLineas(client, pedidoId, prep.lineas);

    await client.query('commit');
    res.status(201).json({ id: pedidoId, total, status: 'RECIBIDO' });
    const etiqueta = b.type === 'domicilio' ? 'a domicilio' : 'para recoger';
    const etiquetaFinal = b.type === 'mesa' ? `en la mesa ${mesa}` : etiqueta;
    push.avisarRoles([ROLES.CAJERO, ROLES.ADMIN, ROLES.MESERO], {
      titulo: `Nuevo pedido ${etiquetaFinal}`, texto: `#${pedidoId} de ${nombre} · $${total.toLocaleString('es-CO')}`,
      datos: { tipo: 'nuevo', pedidoId } });
    push.avisarRoles([ROLES.COCINA], {
      titulo: 'Nuevo pedido en cocina', texto: `#${pedidoId} ${etiquetaFinal}`, datos: { tipo: 'nuevo', pedidoId } });
    push.avisarEstadoCliente(req.uid, pedidoId, 'RECIBIDO');
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}));

// Para "Mi pedido": estado, tipo, total y productos. No expone nombre, celular ni dirección.
// ¿La petición trae la sesión del cliente dueño del pedido? (el teléfono del repartidor solo se le muestra a él)
function esDueno(req, usuarioId) {
  try {
    const h = req.headers.authorization || '';
    if (!h.startsWith('Bearer ') || !usuarioId) return false;
    const d = jwt.verify(h.slice(7), process.env.JWT_SECRET);
    return d.rol === ROLES.CLIENTE && d.uid === usuarioId;
  } catch { return false; }
}

router.get('/orders/:id/status', asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const p = await obtenerPedido(id);
  if (!p) return error(res, 404, 'Pedido no encontrado.');
  const dueno = esDueno(req, (await pool.query('select usuario_id from pedidos where id = $1', [id])).rows[0]?.usuario_id);
  res.json({
    id: p.id,
    status: p.status,
    courier: dueno ? p.courier : null,
    servedAt: p.servedAt,
    paid: p.paid,
    cancelReason: p.cancelReason,
    type: p.type,
    tableNumber: p.tableNumber,
    total: p.total,
    items: p.items.map((i) => ({ name: i.name, quantity: i.quantity, price: i.price, custom: i.custom })),
  });
}));

// ---------- Cocina y administrador ----------
// Lista (por defecto, pedidos activos). Filtros: ?status=RECIBIDO  ?table=5
router.get('/orders', personal, asyncH(async (req, res) => {
  const where = [];
  const params = [];

  if (req.query.status) {
    const estado = String(req.query.status).toUpperCase();
    if (![...ACTIVOS, ...CERRADOS].includes(estado)) return error(res, 400, 'Estado no válido.');
    if (!puedeVer(req.rol, estado)) return error(res, 403, 'No tienes permiso para ver estos pedidos.');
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
    params);
  res.json(rows.map(aPedido));
}));

// Lo mínimo para los sonidos de la web: pedidos activos y los cancelados hace poco. Va antes de /orders/:id.
router.get('/orders/news', personal, asyncH(async (req, res) => {
  const { rows } = await pool.query(
    `select id, tipo, estado, tomado_por_rol from pedidos
      where estado = any($1::text[]) or (estado = 'CANCELADO' and actualizado_en > now() - interval '5 minutes')
      order by id`, [ACTIVOS]);
  res.json(rows.map((r) => ({ id: r.id, type: r.tipo, status: r.estado, takenByRole: r.tomado_por_rol || null })));
}));

router.get('/orders/:id', personal, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const pedido = await obtenerPedido(id);
  if (!pedido) return error(res, 404, 'Pedido no encontrado.');
  if (!puedeVer(req.rol, pedido.status)) return error(res, 403, 'No tienes permiso para ver este pedido.');
  res.json(pedido);
}));

// Avanza el estado: RECIBIDO -> EN_PREPARACION -> LISTO -> ENTREGADO
router.patch('/orders/:id/status', personal, asyncH(async (req, res) => {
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
      if (t.rows[0].estado === 'LISTO') return error(res, 409, 'Primero registra la salida del domicilio con los datos del repartidor.');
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
    [destino, id, previo]);
  if (!r.rowCount) {
    const actual = await pool.query('select estado, tipo, pagado from pedidos where id = $1', [id]);
    if (!actual.rowCount) return error(res, 404, 'Pedido no encontrado.');
    if (actual.rows[0].tipo === 'mesa' && destino === 'ENTREGADO') {
      return error(res, 409, 'Los pedidos de mesa se cierran con Facturar desde la pestaña Mesas.');
    }
    if (destino === 'ENTREGADO' && actual.rows[0].estado === previo && !actual.rows[0].pagado) {
      return error(res, 409, 'Falta que caja confirme el pago antes de entregar el pedido.');
    }
    return error(res, 409, `El pedido está en estado ${actual.rows[0].estado}; no se puede pasar a ${destino}.`);
  }
  const actualizado = await obtenerPedido(id);
  res.json(actualizado);
  await avisarCambio(id, destino);
}));

// Salir pedido (domicilio): LISTO -> EN_CAMINO. Guarda el repartidor y la hora de salida y avisa al cliente.
// No hace falta que el repartidor esté registrado: basta su nombre o código. El celular es opcional.
// collect: 'cliente' = ya pagó por transferencia (queda pagado); deliveryFee (opcional, con collect) se guarda aparte y no suma a ventas;
//          'domiciliario' = él paga a caja el total del pedido, sin el domicilio. Con paymentMethod, ya pagó;
//          sin paymentMethod, queda por cobrar hasta que entregue el dinero.
// Si sale ya pagado, el pedido queda finalizado (ENTREGADO) y pasa al historial. Sin collect (app Android) sale EN_CAMINO como siempre.
// Body: { courier: "R-07" o "Carlos", phone?, collect?, paymentMethod?, deliveryFee?, departureTime?: ISO (por defecto, ahora) }
const TRANSFERENCIAS = ['NEQUI', 'DAVIPLATA', 'BREB'];
const horaLocal = (d) => new Intl.DateTimeFormat('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TZ }).format(d);

router.post('/orders/:id/dispatch', cajeroAdmin, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const q = typeof req.body?.courier === 'string' ? req.body.courier.trim() : '';
  if (!q) return error(res, 400, 'Escribe el nombre o el código del domiciliario.');
  if (q.length > 60) return error(res, 400, 'El nombre del domiciliario es muy largo (máximo 60 letras).');
  const escrito = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  const celular = escrito ? celularColombiano(escrito) : '';
  if (celular === null) return error(res, 400, 'Escribe un celular colombiano válido (10 números, empieza por 3) o déjalo vacío.');

  const cobro = req.body?.collect ?? null;
  if (cobro !== null && !['cliente', 'domiciliario'].includes(cobro)) return error(res, 400, 'Elige si el cliente ya pagó o si se le cobra al domiciliario.');
  const pagoCliente = cobro === 'cliente';
  const metodo = cobro ? String(req.body?.paymentMethod || '').toUpperCase() : '';
  if (pagoCliente && !TRANSFERENCIAS.includes(metodo)) return error(res, 400, 'Elige por dónde hizo la transferencia el cliente.');
  if (cobro === 'domiciliario' && metodo && !METODOS_PAGO.includes(metodo)) return error(res, 400, 'Elige cómo pagó el domiciliario.');
  const yaPago = pagoCliente || !!metodo;
  const envio = cobro ? Number(req.body?.deliveryFee ?? 0) : 0;
  if (!Number.isFinite(envio) || envio < 0 || envio > 1000000) return error(res, 400, 'El valor del domicilio no es válido.');

  let salida = new Date();
  if (req.body?.departureTime !== undefined && req.body.departureTime !== null && req.body.departureTime !== '') {
    salida = new Date(req.body.departureTime);
    const ahora = Date.now();
    if (Number.isNaN(salida.getTime()) || salida.getTime() < ahora - 12 * 3600e3 || salida.getTime() > ahora + 10 * 60e3) {
      return error(res, 400, 'La hora de salida no es válida.');
    }
  }

  // Si coincide con uno registrado (código o nombre completo) se usan sus datos; si no, sale con lo que se escribió.
  const { rows } = await pool.query(
    `select * from repartidores where activo and (upper(codigo) = upper($1) or upper(nombre) = upper($1))
      order by (upper(codigo) = upper($1)) desc limit 2`, [q]);
  const porCodigo = rows[0]?.codigo.toUpperCase() === q.toUpperCase();
  const reg = porCodigo || rows.length === 1 ? rows[0] : null;
  const rp = {
    id: reg?.id ?? null, codigo: reg?.codigo ?? '', nombre: reg?.nombre ?? q, telefono: celular || reg?.telefono || '',
  };

  // Si ya pagaron (cliente o domiciliario), queda confirmado en el mismo paso. Si caja ya lo había confirmado, ese pago no se cambia.
  const datos = [id, rp.id, rp.codigo, rp.nombre, rp.telefono, salida];
  let pago = '';
  const estado = yaPago ? "'ENTREGADO'" : cobro ? "case when pagado then 'ENTREGADO' else 'EN_CAMINO' end" : "'EN_CAMINO'";
  if (yaPago) {
    const yo = await quienSoy(pool, req);
    datos.push(metodo, yo.nombre, yo.rol);
    pago = `, pagado = true, pagado_en = coalesce(pagado_en, now()),
            metodo_pago = case when pagado then metodo_pago else $7 end,
            cobrado_por_nombre = case when pagado then cobrado_por_nombre else $8 end,
            cobrado_por_rol = case when pagado then cobrado_por_rol else $9 end`;
  }
  // El valor del domicilio se guarda aparte (no suma a las ventas), haya pagado o no.
  if (envio > 0) { datos.push(envio); pago += `, valor_domicilio = $${datos.length}`; }
  const r = await pool.query(
    `update pedidos set estado = ${estado}, repartidor_id = $2, repartidor_codigo = $3, repartidor_nombre = $4,
            repartidor_telefono = $5, salida_en = $6, actualizado_en = now()${pago}
      where id = $1 and tipo = 'domicilio' and estado = 'LISTO' returning usuario_id`,
    datos).catch((e) => { if (e.code === '42703') return null; throw e; });
  if (!r) return error(res, 503, 'Todavía no se puede guardar el valor del domicilio: falta aplicar la migración 014 en la base de datos.');
  if (!r.rowCount) {
    const a = await pool.query('select tipo, estado from pedidos where id = $1', [id]);
    if (!a.rowCount) return error(res, 404, 'Pedido no encontrado.');
    if (a.rows[0].tipo !== 'domicilio') return error(res, 400, 'Solo los domicilios llevan repartidor.');
    const e = a.rows[0].estado;
    return error(res, 409, e === 'EN_CAMINO' || e === 'ENTREGADO' ? 'Este domicilio ya salió.'
      : ['RECIBIDO', 'EN_PREPARACION'].includes(e) ? 'El pedido todavía no está listo.'
      : `El pedido está en estado ${e}; no puede salir.`);
  }
  const pedido = await obtenerPedido(id);
  res.json(pedido);

  push.avisarUsuario(r.rows[0].usuario_id, {
    titulo: 'Tu domicilio ya salió',
    texto: `${rp.nombre}${rp.codigo ? ` (${rp.codigo})` : ''} lleva tu pedido #${id}. Salió a las ${horaLocal(salida)}.`,
    datos: { tipo: 'estado', pedidoId: id, estado: 'EN_CAMINO', courierName: rp.nombre, courierCode: rp.codigo,
             courierPhone: rp.telefono, departedAt: salida.getTime() },
  });
}));

// Confirmar el pago (solo caja o administrador). Recoger y domicilio no se entregan sin esto.
// Body: { paymentMethod?: 'EFECTIVO' | ... } (si cambia la forma de pago al cobrar).
router.post('/orders/:id/pay', cajeroAdmin, asyncH(async (req, res) => {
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
    [id, metodo, yo.nombre, yo.rol]);
  if (!r.rowCount) {
    const a = await pool.query('select tipo, estado, pagado from pedidos where id = $1', [id]);
    if (!a.rowCount) return error(res, 404, 'Pedido no encontrado.');
    if (a.rows[0].tipo === 'mesa') return error(res, 409, 'Las mesas se cobran con "Cobrar" en la cuenta de la mesa.');
    if (a.rows[0].estado === 'CANCELADO') return error(res, 409, 'Un pedido cancelado no se cobra.');
    return error(res, 409, 'Este pedido ya estaba pagado.');
  }
  res.json(await obtenerPedido(id));
}));

// Mis pedidos (cliente con sesión): los más recientes primero.
router.get('/cuentas/me/orders', soloCliente, asyncH(async (req, res) => {
  const { rows } = await pool.query(
    `${SELECT_PEDIDOS} where p.usuario_id = $1 group by p.id order by p.id desc limit 50`, [req.uid]);
  res.json(rows.map(aPedido));
}));

// ---------- Cajero: cuenta de una mesa ----------
const numeroMesa = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 200 ? n : null;
};

// Pedidos pendientes de pago de una mesa (la cuenta abierta).
router.get('/tables/:numero/account', salon, asyncH(async (req, res) => {
  const n = numeroMesa(req.params.numero);
  if (!n) return error(res, 400, 'Mesa no válida.');
  const { rows } = await pool.query(
    `${SELECT_PEDIDOS} where p.tipo = 'mesa' and p.numero_mesa = $1 and p.estado = any($2::text[])
      group by p.id order by p.id`, [n, ACTIVOS]);
  const orders = rows.map(aPedido);
  const cfg = await negocio.leerTodo();
  // Lo que se cobró antes de servir ya no se vuelve a cobrar: los totales son solo de lo que falta por pagar.
  const sub = orders.filter((o) => !o.paid).reduce((s, o) => s + o.total, 0);
  const paidTotal = orders.filter((o) => o.paid).reduce((s, o) => s + o.total, 0);
  const t = negocio.totales(sub, cfg.impuestos);
  const m = await pool.query('select zona, capacidad, propina_sugerida, (select nombre from usuarios u where u.id = mesas.mesero_id) as mesero from mesas where numero = $1', [n]);
  const info = m.rows[0] || {};
  res.json({
    number: n, orders, total: t.total, subtotal: t.subtotal, inc: t.inc, paidTotal,
    suggestedTip: info.propina_sugerida === false ? 0 : t.suggestedTip, tipRate: t.tipRate,
    zone: info.zona || null, capacity: info.capacidad || null, waiter: info.mesero || null,
    openedAt: orders.length ? orders[0].createdAt : null,
  });
}));

// El cajero carga un pedido a una mesa (ej.: en la mesa 1 pidieron un jugo).
router.post('/tables/:numero/orders', salon, asyncH(async (req, res) => {
  const n = numeroMesa(req.params.numero);
  if (!n) return error(res, 400, 'Mesa no válida.');
  const b = req.body || {};
  const nota = typeof b.note === 'string' ? b.note.trim() : '';
  if (nota.length > 300) return error(res, 400, 'Las observaciones son muy largas (máximo 300 caracteres).');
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
      'select (select nombre from usuarios u where u.id = mesas.mesero_id) as mesero from mesas where numero = $1 and activa = true', [n]);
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
      [`Mesa ${n}`, n, nota, total, jor.rows[0].id, yo.nombre, yo.rol, m.rows[0].mesero]);
    await guardarLineas(client, ped.rows[0].id, prep.lineas);
    await client.query('commit');
    res.status(201).json(await obtenerPedido(ped.rows[0].id));
    push.avisarRoles([ROLES.COCINA], {
      titulo: 'Nuevo pedido en cocina', texto: `#${ped.rows[0].id} Mesa ${n}`, datos: { tipo: 'nuevo', pedidoId: ped.rows[0].id } });
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}));

// El personal toma un pedido para llevar o a domicilio (cliente en el mostrador o por teléfono).
// Body: { type: 'recoger'|'domicilio', customerName, phone?, address?, neighborhood?, paymentMethod?, note?, items }
router.post('/salon/orders', salon, asyncH(async (req, res) => {
  const b = req.body || {};
  if (!['recoger', 'domicilio'].includes(b.type)) return error(res, 400, 'Elige si es para llevar o a domicilio.');
  const domicilio = b.type === 'domicilio';

  const nombre = typeof b.customerName === 'string' ? b.customerName.trim() : '';
  if (nombre.length < 2 || nombre.length > 60) return error(res, 400, 'Escribe el nombre del cliente (entre 2 y 60 letras).');
  // Para llevar, el celular es opcional: el cliente suele estar esperando en el local.
  const escrito = typeof b.phone === 'string' ? b.phone.trim() : '';
  const celular = escrito ? celularColombiano(escrito) : '';
  if (celular === null || (domicilio && !celular)) {
    return error(res, 400, 'Escribe un celular colombiano válido (10 números, empieza por 3).');
  }
  let direccion = null;
  let barrio = null;
  if (domicilio) {
    direccion = typeof b.address === 'string' ? b.address.trim() : '';
    barrio = typeof b.neighborhood === 'string' ? b.neighborhood.trim() : '';
    if (direccion.length < 5 || direccion.length > 120) return error(res, 400, 'Escribe la dirección de entrega (mínimo 5 letras).');
    if (barrio.length < 2 || barrio.length > 80) return error(res, 400, 'Escribe el barrio o conjunto.');
  }
  const metodo = String(b.paymentMethod || 'EFECTIVO').toUpperCase();
  if (!METODOS_PAGO.includes(metodo)) return error(res, 400, 'Elige un método de pago válido.');
  const nota = typeof b.note === 'string' ? b.note.trim() : '';
  if (nota.length > 300) return error(res, 400, 'Las observaciones son muy largas (máximo 300 caracteres).');

  const client = await pool.connect();
  try {
    await client.query('begin');
    const jor = await client.query('select id from jornadas where cerrada_en is null');
    if (!jor.rowCount) {
      await client.query('rollback');
      return error(res, 409, 'Primero abre la jornada.');
    }
    const prep = await prepararLineas(client, b.items, { notaBasta: true });
    if (prep.fallo) {
      await client.query('rollback');
      return error(res, prep.fallo[0], prep.fallo[1]);
    }
    const yo = await quienSoy(client, req);
    const ped = await client.query(
      `insert into pedidos (nombre_cliente, celular, tipo, direccion, barrio, observaciones, total, estado, metodo_pago, jornada_id,
                            tomado_por_nombre, tomado_por_rol)
       values ($1,$2,$3,$4,$5,$6,$7,'RECIBIDO',$8,$9,$10,$11) returning id`,
      [nombre, celular, b.type, direccion, barrio, nota, prep.total, metodo, jor.rows[0].id, yo.nombre, yo.rol]);
    const id = ped.rows[0].id;
    await guardarLineas(client, id, prep.lineas);
    await client.query('commit');
    res.status(201).json(await obtenerPedido(id));
    const etiqueta = domicilio ? 'a domicilio' : 'para llevar';
    push.avisarRoles([ROLES.COCINA], { titulo: 'Nuevo pedido en cocina', texto: `#${id} ${etiqueta}`, datos: { tipo: 'nuevo', pedidoId: id } });
    // Si lo tomó un mesero, caja debe enterarse porque es quien lo cobra.
    if (req.rol === ROLES.MESERO) {
      push.avisarRoles([ROLES.CAJERO], { titulo: `Nuevo pedido ${etiqueta}`, texto: `#${id} de ${nombre} · $${prep.total.toLocaleString('es-CO')}`, datos: { tipo: 'nuevo', pedidoId: id } });
    }
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}));

// El personal corrige un pedido para llevar o a domicilio (productos, datos del cliente, pago e indicaciones).
// Solo mientras no esté listo ni pagado, para no cambiar algo que ya salió de cocina o ya se cobró.
router.put('/salon/orders/:id', salon, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const b = req.body || {};
  const actual = await pool.query('select tipo, estado, pagado from pedidos where id = $1', [id]);
  if (!actual.rowCount) return error(res, 404, 'Ese pedido no existe.');
  const ped = actual.rows[0];
  if (!['recoger', 'domicilio'].includes(ped.tipo)) return error(res, 400, 'Solo se editan pedidos para llevar o a domicilio.');
  if (!['RECIBIDO', 'EN_PREPARACION'].includes(ped.estado)) return error(res, 409, 'Este pedido ya salió de cocina: ya no se puede editar.');
  if (ped.pagado) return error(res, 409, 'Este pedido ya está pagado: ya no se puede editar.');
  const domicilio = ped.tipo === 'domicilio';

  const nombre = typeof b.customerName === 'string' ? b.customerName.trim() : '';
  if (nombre.length < 2 || nombre.length > 60) return error(res, 400, 'Escribe el nombre del cliente (entre 2 y 60 letras).');
  const escrito = typeof b.phone === 'string' ? b.phone.trim() : '';
  const celular = escrito ? celularColombiano(escrito) : '';
  if (celular === null || (domicilio && !celular)) {
    return error(res, 400, 'Escribe un celular colombiano válido (10 números, empieza por 3).');
  }
  let direccion = null;
  let barrio = null;
  if (domicilio) {
    direccion = typeof b.address === 'string' ? b.address.trim() : '';
    barrio = typeof b.neighborhood === 'string' ? b.neighborhood.trim() : '';
    if (direccion.length < 5 || direccion.length > 120) return error(res, 400, 'Escribe la dirección de entrega (mínimo 5 letras).');
    if (barrio.length < 2 || barrio.length > 80) return error(res, 400, 'Escribe el barrio o conjunto.');
  }
  const metodo = String(b.paymentMethod || 'EFECTIVO').toUpperCase();
  if (!METODOS_PAGO.includes(metodo)) return error(res, 400, 'Elige un método de pago válido.');
  const nota = typeof b.note === 'string' ? b.note.trim() : '';
  if (nota.length > 300) return error(res, 400, 'Las observaciones son muy largas (máximo 300 caracteres).');

  const client = await pool.connect();
  try {
    await client.query('begin');
    const prep = await prepararLineas(client, b.items, { notaBasta: true });
    if (prep.fallo) {
      await client.query('rollback');
      return error(res, prep.fallo[0], prep.fallo[1]);
    }
    // Se vuelve a revisar el estado dentro de la transacción por si cocina lo terminó o caja lo cobró mientras tanto.
    const r = await client.query(
      `update pedidos set nombre_cliente = $2, celular = $3, direccion = $4, barrio = $5, metodo_pago = $6,
              observaciones = $7, total = $8, actualizado_en = now()
        where id = $1 and estado in ('RECIBIDO', 'EN_PREPARACION') and pagado = false returning id`,
      [id, nombre, celular, direccion, barrio, metodo, nota, prep.total]);
    if (!r.rowCount) {
      await client.query('rollback');
      return error(res, 409, 'El pedido cambió mientras lo editabas (ya está listo o pagado). Revisa y vuelve a intentar.');
    }
    await client.query('delete from detalle_pedido where pedido_id = $1', [id]);
    await guardarLineas(client, id, prep.lineas);
    await client.query('commit');
    res.json(await obtenerPedido(id));
    push.avisarRoles([ROLES.COCINA], { titulo: 'Pedido modificado', texto: `#${id} cambió: revisa la comanda`, datos: { tipo: 'nuevo', pedidoId: id } });
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}));

// Agrega o corrige solo las observaciones de un pedido (de cualquier tipo) que sigue en cocina o en la plancha.
// No toca productos ni precios: por eso también sirve si ya está pagado.
// Body: { note?, items?: [{ lineId, note }] } — lo que no se manda queda como estaba.
router.patch('/orders/:id/notes', salon, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const b = req.body || {};
  const conNota = b.note !== undefined;
  if (conNota && typeof b.note !== 'string') return error(res, 400, 'La observación no es válida.');
  const nota = conNota ? b.note.trim() : '';
  if (nota.length > 300) return error(res, 400, 'Las observaciones son muy largas (máximo 300 caracteres).');
  const items = b.items === undefined ? [] : b.items;
  if (!Array.isArray(items) || items.length > 50 || items.some((i) => !parseId(i?.lineId) || typeof i.note !== 'string')) {
    return error(res, 400, 'Las observaciones de los productos no son válidas.');
  }
  const cambios = items.map((i) => ({ linea: Number(i.lineId), nota: i.note.replace(/\s+/g, ' ').trim() }));
  if (cambios.some((c) => c.nota.length > 140)) return error(res, 400, 'La observación de un producto es muy larga (máximo 140 caracteres).');
  if (!conNota && !cambios.length) return error(res, 400, 'No hay observaciones para guardar.');

  const client = await pool.connect();
  try {
    await client.query('begin');
    const { rows } = await client.query('select tipo, numero_mesa, estado from pedidos where id = $1 for update', [id]);
    const fallar = async (codigo, texto) => { await client.query('rollback'); return error(res, codigo, texto); };
    if (!rows.length) return await fallar(404, 'Ese pedido no existe.');
    if (!['RECIBIDO', 'EN_PREPARACION'].includes(rows[0].estado)) return await fallar(409, 'Este pedido ya salió de cocina: ya no se le pueden cambiar las observaciones.');
    for (const c of cambios) {
      const l = await client.query('select personalizacion from detalle_pedido where id = $1 and pedido_id = $2', [c.linea, id]);
      if (!l.rowCount) return await fallar(409, 'El pedido cambió mientras escribías. Vuelve a abrirlo e intenta de nuevo.');
      const { note: _antes, ...resto } = l.rows[0].personalizacion || {};
      const nueva = { remove: [], choices: [], ...resto, ...(c.nota ? { note: c.nota } : {}) };
      const vacia = !nueva.remove.length && !nueva.choices.length && !nueva.note;
      await client.query('update detalle_pedido set personalizacion = $2 where id = $1', [c.linea, vacia ? null : JSON.stringify(nueva)]);
    }
    await client.query('update pedidos set observaciones = case when $2 then $3 else observaciones end, actualizado_en = now() where id = $1', [id, conNota, nota]);
    await client.query('commit');
    res.json(await obtenerPedido(id));
    const donde = rows[0].tipo === 'mesa' ? `Mesa ${rows[0].numero_mesa}` : rows[0].tipo === 'domicilio' ? 'Domicilio' : 'Para llevar';
    push.avisarRoles([ROLES.COCINA], { titulo: 'Cambió una observación', texto: `#${id} (${donde}): revisa la comanda`, datos: { tipo: 'nuevo', pedidoId: id } });
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}));

// Pone o cambia las adiciones de un plato que ya se envió, mientras siga en cocina o en la plancha y no esté pagado.
// Si de ese plato hay varios (2× filete) y solo uno lleva la adición, ese se separa en su propia línea.
// Body: { items: [{ lineId, quantity, addons: ['Tocineta', 'Tocineta', 'Queso'] }] } — addons es la lista completa que queda.
router.post('/orders/:id/addons', salon, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const items = req.body?.items;
  if (!Array.isArray(items) || !items.length || items.length > 50
    || items.some((i) => !parseId(i?.lineId) || !parseId(i.quantity) || !Array.isArray(i.addons) || i.addons.some((a) => typeof a !== 'string'))) {
    return error(res, 400, 'Elige qué adición quieres poner.');
  }

  const client = await pool.connect();
  try {
    await client.query('begin');
    const fallar = async (codigo, texto) => { await client.query('rollback'); return error(res, codigo, texto); };
    const { rows } = await client.query('select tipo, numero_mesa, estado, pagado from pedidos where id = $1 for update', [id]);
    if (!rows.length) return await fallar(404, 'Ese pedido no existe.');
    const ped = rows[0];
    if (!['RECIBIDO', 'EN_PREPARACION'].includes(ped.estado)) return await fallar(409, 'Este pedido ya salió de cocina: ya no se le pueden poner adiciones.');
    if (ped.pagado) return await fallar(409, 'Este pedido ya está pagado: pide la adición como un producto nuevo.');

    const catalogo = await catalogoAdiciones(client);
    const { rows: lineas } = await client.query(
      'select id, producto_id, nombre_producto, cantidad, precio_unitario, personalizacion from detalle_pedido where pedido_id = $1', [id]);
    const platos = [];
    for (const it of items) {
      const l = lineas.find((x) => x.id === Number(it.lineId));
      const n = Number(it.quantity);
      if (!l || n > l.cantidad) return await fallar(409, 'El pedido cambió mientras elegías. Vuelve a abrirlo e intenta de nuevo.');
      const antes = l.personalizacion || {};
      const viejas = (antes.choices || []).filter((c) => c.group === ADICION);
      // Las que ya tenía conservan el precio con que se pidieron.
      const e = revisarAdiciones(it.addons, [...viejas.map((c) => ({ titulo: c.option, precio: c.price })), ...catalogo], l.nombre_producto);
      if (e.fallo) return await fallar(400, e.fallo);
      const nueva = { remove: [], ...antes, choices: [...(antes.choices || []).filter((c) => c.group !== ADICION), ...e.choices] };
      const vacia = !nueva.remove.length && !nueva.choices.length && !nueva.note;
      const suma = (cs) => cs.reduce((s, c) => s + Math.round(Number(c.price) * 100), 0);
      const precio = (Math.round(Number(l.precio_unitario) * 100) - suma(viejas) + suma(e.choices)) / 100;
      const custom = vacia ? null : JSON.stringify(nueva);
      if (n === l.cantidad) {
        await client.query('update detalle_pedido set personalizacion = $2, precio_unitario = $3 where id = $1', [l.id, custom, precio]);
        l.cantidad = 0; // esta línea ya quedó: no se vuelve a tocar en este cambio
      } else {
        await client.query('update detalle_pedido set cantidad = cantidad - $2 where id = $1', [l.id, n]);
        l.cantidad -= n;
        await client.query(
          `insert into detalle_pedido (pedido_id, producto_id, nombre_producto, cantidad, precio_unitario, personalizacion)
           values ($1, $2, $3, $4, $5, $6)`, [id, l.producto_id, l.nombre_producto, n, precio, custom]);
      }
      platos.push(l.nombre_producto);
    }
    await client.query(
      `update pedidos set total = (select sum(cantidad * precio_unitario) from detalle_pedido where pedido_id = $1), actualizado_en = now()
        where id = $1`, [id]);
    await client.query('commit');
    res.json(await obtenerPedido(id));
    const donde = ped.tipo === 'mesa' ? `Mesa ${ped.numero_mesa}` : ped.tipo === 'domicilio' ? 'Domicilio' : 'Para llevar';
    push.avisarRoles([ROLES.COCINA], { titulo: 'Cambió una adición', texto: `#${id} (${donde}): ${[...new Set(platos)].join(', ')}`, datos: { tipo: 'nuevo', pedidoId: id } });
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}));

// Quita productos de un pedido (de cualquier tipo) que sigue en cocina o en la plancha: el cliente ya no los quiere.
// El total se vuelve a calcular con lo que queda. No toca uno ya pagado.
// Si el pedido queda vacío: en una mesa que tiene otros pedidos abiertos, ese pedido se cancela solo; si no, se rechaza.
// Body: { items: [{ lineId, quantity }] } — quantity es cuántos se quitan.
router.post('/orders/:id/remove-items', salon, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const items = req.body?.items;
  if (!Array.isArray(items) || !items.length || items.length > 50 || items.some((i) => !parseId(i?.lineId) || !parseId(i.quantity))
    || new Set(items.map((i) => Number(i.lineId))).size !== items.length) {
    return error(res, 400, 'Elige qué producto quieres eliminar.');
  }

  const client = await pool.connect();
  try {
    await client.query('begin');
    const fallar = async (codigo, texto) => { await client.query('rollback'); return error(res, codigo, texto); };
    const { rows } = await client.query('select tipo, numero_mesa, estado, pagado from pedidos where id = $1 for update', [id]);
    if (!rows.length) return await fallar(404, 'Ese pedido no existe.');
    const ped = rows[0];
    if (!['RECIBIDO', 'EN_PREPARACION'].includes(ped.estado)) return await fallar(409, 'Este pedido ya salió de cocina: ya no se le pueden quitar productos.');
    if (ped.pagado) return await fallar(409, 'Este pedido ya está pagado: no se le pueden quitar productos.');

    const { rows: lineas } = await client.query('select id, nombre_producto, cantidad from detalle_pedido where pedido_id = $1', [id]);
    const quitados = [];
    for (const it of items) {
      const l = lineas.find((x) => x.id === Number(it.lineId));
      const n = Number(it.quantity);
      if (!l || n > l.cantidad) return await fallar(409, 'El pedido cambió mientras elegías. Vuelve a abrirlo e intenta de nuevo.');
      l.cantidad -= n;
      quitados.push(`${n}× ${l.nombre_producto}`);
    }
    const avisarCocina = () => {
      const donde = ped.tipo === 'mesa' ? `Mesa ${ped.numero_mesa}` : ped.tipo === 'domicilio' ? 'Domicilio' : 'Para llevar';
      push.avisarRoles([ROLES.COCINA], { titulo: 'Quitaron un producto', texto: `#${id} (${donde}): ya no va ${quitados.join(', ')}`, datos: { tipo: 'nuevo', pedidoId: id } });
    };
    if (!lineas.some((l) => l.cantidad > 0)) {
      const otros = ped.tipo === 'mesa' ? await client.query(
        "select 1 from pedidos where tipo = 'mesa' and numero_mesa = $1 and id <> $2 and estado = any($3::text[]) limit 1", [ped.numero_mesa, id, ACTIVOS]) : null;
      if (!otros?.rowCount) return await fallar(409, 'El pedido quedaría vacío. Si el cliente ya no quiere nada, cancélalo.');
      await client.query(
        "update pedidos set estado = 'CANCELADO', motivo_cancelacion = 'Se quitó de la cuenta de la mesa', actualizado_en = now() where id = $1", [id]);
      await client.query('commit');
      res.json(await obtenerPedido(id));
      avisarCocina();
      return;
    }
    for (const it of items) {
      const l = lineas.find((x) => x.id === Number(it.lineId));
      if (l.cantidad === 0) await client.query('delete from detalle_pedido where id = $1', [l.id]);
      else await client.query('update detalle_pedido set cantidad = $2 where id = $1', [l.id, l.cantidad]);
    }
    await client.query(
      `update pedidos set total = (select sum(cantidad * precio_unitario) from detalle_pedido where pedido_id = $1), actualizado_en = now()
        where id = $1`, [id]);
    await client.query('commit');
    res.json(await obtenerPedido(id));
    avisarCocina();
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}));

// Lee el método de pago y las observaciones que mandan al cobrar una mesa.
function datosCobroMesa(req, res) {
  const metodo = String(req.body?.paymentMethod || '').toUpperCase();
  if (!METODOS_PAGO.includes(metodo)) { error(res, 400, 'Elige un método de pago válido.'); return null; }
  // Observaciones del cobro (opcional): se suman a las del primer pedido cobrado y se ven en el historial.
  const obs = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
  if (obs.length > 200) { error(res, 400, 'Las observaciones son muy largas (máximo 200 caracteres).'); return null; }
  return { metodo, obs };
}

// Facturar: el cliente pagó. Todos los pedidos de la mesa pasan a ENTREGADO y la mesa queda libre.
// Lo que ya se cobró antes de servir no se vuelve a cobrar: conserva su pago y solo se cierra.
router.post('/tables/:numero/bill', salon, asyncH(async (req, res) => {
  const n = numeroMesa(req.params.numero);
  if (!n) return error(res, 400, 'Mesa no válida.');
  const d = datosCobroMesa(req, res);
  if (!d) return;
  const { metodo, obs } = d;
  const cfg = await negocio.leerTodo();
  const cuenta = await pool.query(
    `select coalesce(sum(total) filter (where not pagado), 0) as sub from pedidos
      where tipo = 'mesa' and numero_mesa = $1 and estado = any($2::text[])`, [n, ACTIVOS]);
  const t = negocio.totales(cuenta.rows[0].sub, cfg.impuestos);
  // Propina voluntaria: la decide el cliente. Nunca más del 10 % del subtotal.
  let propina = req.body?.tip === undefined ? 0 : Number(req.body.tip);
  if (!Number.isFinite(propina) || propina < 0) return error(res, 400, 'La propina no es válida.');
  if (propina > Math.round(t.subtotal * 10) / 100) return error(res, 400, 'La propina voluntaria no puede superar el 10 % de la cuenta.');
  propina = Math.round(propina * 100) / 100;
  const yo = await quienSoy(pool, req);
  const cliente = await pool.connect();
  try {
    await cliente.query('begin');
    const porPagar = await cliente.query(
      `select id from pedidos where tipo = 'mesa' and numero_mesa = $1 and estado = any($2::text[]) and not pagado
        order by id for update`, [n, ACTIVOS]);
    const r = await cliente.query(
      `update pedidos set estado = 'ENTREGADO', actualizado_en = now(), servido_en = coalesce(servido_en, now()),
              metodo_pago = case when pagado then metodo_pago else $3 end,
              pagado_en = case when pagado then pagado_en else now() end,
              cobrado_por_nombre = case when pagado then cobrado_por_nombre else $4 end,
              cobrado_por_rol = case when pagado then cobrado_por_rol else $5 end,
              pagado = true
        where tipo = 'mesa' and numero_mesa = $1 and estado = any($2::text[])
        returning id, total`, [n, ACTIVOS, metodo, yo.nombre, yo.rol]);
    if (!r.rowCount) { await cliente.query('rollback'); return error(res, 409, 'Esta mesa no tiene pedidos por facturar.'); }
    // El impuesto y la propina de lo cobrado ahora se guardan en el primer pedido que se cobró ahora.
    // Si todo ya estaba pagado, solo se cierra la mesa (las observaciones van en su primer pedido).
    const primero = porPagar.rowCount ? porPagar.rows[0].id : r.rows[0].id;
    await cliente.query(
      `update pedidos set propina = coalesce($2::numeric, propina), inc = coalesce($3::numeric, inc),
              observaciones = case when $4 = '' then observaciones else concat_ws(' · ', nullif(observaciones, ''), 'Al cobrar: ' || $4) end
        where id = $1`, [primero, porPagar.rowCount ? propina : null, porPagar.rowCount ? t.inc : null, obs]);
    await cliente.query(
      "update llamados set estado = 'ATENDIDO', atendido_en = now() where numero_mesa = $1 and estado = 'PENDIENTE'", [n]);
    await cliente.query('commit');
    const cobrado = porPagar.rowCount ? propina : 0;
    res.json({ billed: r.rowCount, subtotal: t.subtotal, inc: t.inc, tip: cobrado,
      total: Math.round((t.total + cobrado) * 100) / 100, paymentMethod: metodo });
  } catch (e) {
    await cliente.query('rollback').catch(() => {});
    throw e;
  } finally {
    cliente.release();
  }
}));

// Cobrar antes de servir: la mesa paga lo que pidió, pero los pedidos siguen en cocina y la mesa sigue abierta.
// Quedan pagados; cuando ya se sirvió, «Liberar mesa» (facturar) solo la cierra sin volver a cobrar.
router.post('/tables/:numero/prepay', salon, asyncH(async (req, res) => {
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
        returning id, total`, [n, ACTIVOS, metodo, yo.nombre, yo.rol]);
    if (!r.rowCount) { await cliente.query('rollback'); return error(res, 409, 'Esta mesa no tiene nada por cobrar.'); }
    const ids = r.rows.map((x) => x.id).sort((a, b) => a - b);
    const t = negocio.totales(r.rows.reduce((s, x) => s + Number(x.total), 0), cfg.impuestos);
    await cliente.query(
      `update pedidos set inc = $2,
              observaciones = case when $3 = '' then observaciones else concat_ws(' · ', nullif(observaciones, ''), 'Al cobrar: ' || $3) end
        where id = $1`, [ids[0], t.inc, obs]);
    await cliente.query('commit');
    res.json({ billed: r.rowCount, subtotal: t.subtotal, inc: t.inc, tip: 0, total: t.total, paymentMethod: metodo });
  } catch (e) {
    await cliente.query('rollback').catch(() => {});
    throw e;
  } finally {
    cliente.release();
  }
}));

// "Ya lo serví": el mesero llevó el pedido a la mesa. La cuenta sigue abierta hasta cobrar.
router.post('/orders/:id/served', salon, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const r = await pool.query(
    `update pedidos set servido_en = now(), actualizado_en = now()
      where id = $1 and tipo = 'mesa' and estado = 'LISTO' and servido_en is null returning id, usuario_id`, [id]);
  if (!r.rowCount) return error(res, 409, 'Este pedido no está listo para servir o ya se sirvió.');
  res.json(await obtenerPedido(id));
  push.avisarUsuario(r.rows[0].usuario_id, { titulo: 'Ya lo llevamos', texto: `Tu pedido #${id} va hacia tu mesa.`, datos: { tipo: 'estado', pedidoId: id, estado: 'LISTO' } });
}));

// ---------- Cajero y administrador ----------
router.post('/orders/:id/cancel', cajeroAdmin, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const motivo = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (motivo.length > 200) return error(res, 400, 'El motivo es muy largo (máximo 200 caracteres).');

  const r = await pool.query(
    `update pedidos set estado = 'CANCELADO', motivo_cancelacion = $2, actualizado_en = now()
      where id = $1 and estado = any($3::text[]) returning id`,
    [id, motivo || null, EN_COCINA]);
  if (!r.rowCount) {
    const actual = await pool.query('select estado from pedidos where id = $1', [id]);
    if (!actual.rowCount) return error(res, 404, 'Pedido no encontrado.');
    const estado = actual.rows[0].estado;
    return error(res, 409, estado === 'ENTREGADO' ? 'Un pedido entregado ya no se puede cancelar.'
      : estado === 'EN_CAMINO' ? 'El domicilio ya salió; no se puede cancelar.'
      : 'Este pedido ya estaba cancelado.');
  }
  res.json(await obtenerPedido(id));
  await avisarCambio(id, 'CANCELADO');
}));

// Pasa todo lo que tiene abierto una mesa (pedidos y llamados) a otra mesa que esté libre.
// Body: { tableNumber }
router.post('/tables/:numero/move', salon, asyncH(async (req, res) => {
  const de = numeroMesa(req.params.numero);
  const a = numeroMesa(req.body?.tableNumber);
  if (!de || !a) return error(res, 400, 'Mesa no válida.');
  if (de === a) return error(res, 400, 'El pedido ya está en esa mesa.');

  const client = await pool.connect();
  try {
    await client.query('begin');
    const fallar = async (codigo, texto) => { await client.query('rollback'); return error(res, codigo, texto); };
    // Se bloquean las dos mesas (siempre en el mismo orden) para que dos cambios a la vez no se crucen.
    const m = await client.query('select numero, activa from mesas where numero = any($1::int[]) order by numero for update', [[de, a]]);
    if (!m.rows.some((x) => x.numero === a && x.activa)) return await fallar(409, 'Esa mesa no está registrada o no está activa.');
    const ocupada = await client.query("select 1 from pedidos where tipo = 'mesa' and numero_mesa = $1 and estado = any($2::text[]) limit 1", [a, ACTIVOS]);
    if (ocupada.rowCount) return await fallar(409, `La mesa ${a} está ocupada. Elige una mesa libre.`);
    const r = await client.query(
      `update pedidos set numero_mesa = $2, actualizado_en = now()
        where tipo = 'mesa' and numero_mesa = $1 and estado = any($3::text[]) returning id, estado`, [de, a, ACTIVOS]);
    if (!r.rowCount) return await fallar(409, `La mesa ${de} no tiene pedidos para pasar.`);
    // Los llamados también se pasan; si la otra mesa ya tenía uno igual, no se repite.
    await client.query(
      `update llamados l set estado = 'ATENDIDO', atendido_en = now()
        where numero_mesa = $1 and estado = 'PENDIENTE'
          and exists (select 1 from llamados x where x.numero_mesa = $2 and x.tipo = l.tipo and x.estado = 'PENDIENTE')`, [de, a]);
    await client.query("update llamados set numero_mesa = $2 where numero_mesa = $1 and estado = 'PENDIENTE'", [de, a]);
    await client.query('commit');
    res.json({ from: de, to: a, moved: r.rowCount });
    if (r.rows.some((x) => EN_COCINA.includes(x.estado))) {
      push.avisarRoles([ROLES.COCINA], { titulo: 'Cambio de mesa', texto: `Lo de la mesa ${de} ahora es de la mesa ${a}`, datos: { tipo: 'nuevo', pedidoId: r.rows[0].id } });
    }
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}));

// Cambia la mesa de un pedido activo. La mesa nueva debe estar registrada y activa.
router.patch('/orders/:id/table', cajeroAdmin, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const mesa = Number(req.body?.tableNumber);
  if (!Number.isInteger(mesa) || mesa < 1 || mesa > 200) return error(res, 400, 'Escribe un número de mesa válido.');

  const m = await pool.query('select 1 from mesas where numero = $1 and activa = true', [mesa]);
  if (!m.rowCount) return error(res, 409, 'Esa mesa no está registrada o no está activa.');

  const r = await pool.query(
    `update pedidos set numero_mesa = $2, actualizado_en = now()
      where id = $1 and tipo = 'mesa' and estado = any($3::text[]) returning id`,
    [id, mesa, ACTIVOS]);
  if (!r.rowCount) {
    const p = await pool.query('select tipo, estado from pedidos where id = $1', [id]);
    if (!p.rowCount) return error(res, 404, 'Pedido no encontrado.');
    if (p.rows[0].tipo !== 'mesa') return error(res, 409, 'Este pedido no es para mesa.');
    return error(res, 409, 'Solo se puede cambiar la mesa de un pedido activo.');
  }
  res.json(await obtenerPedido(id));
}));

// Corrige el método de pago (no se procesa ningún pago real, solo se registra).
router.patch('/orders/:id/payment', cajeroAdmin, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const metodo = String(req.body?.paymentMethod || '').toUpperCase();
  if (!METODOS_PAGO.includes(metodo)) return error(res, 400, 'Elige un método de pago válido.');

  const r = await pool.query(
    `update pedidos set metodo_pago = $2, actualizado_en = now()
      where id = $1 and estado <> 'CANCELADO' returning id`,
    [id, metodo]);
  if (!r.rowCount) {
    const p = await pool.query('select 1 from pedidos where id = $1', [id]);
    return p.rowCount ? error(res, 409, 'Un pedido cancelado no se modifica.') : error(res, 404, 'Pedido no encontrado.');
  }
  res.json(await obtenerPedido(id));
}));

// Todo lo que se pidió en una jornada (abierta o cerrada), con productos, opciones y quién atendió.
router.get('/admin/jornadas/:id/detail', soloAdmin, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const { rows } = await pool.query(`${SELECT_PEDIDOS} where p.jornada_id = $1 group by p.id order by p.id`, [id]);
  res.json(rows.map(aPedido));
}));

// Historial: pedidos entregados y cancelados.
// Filtros: ?q=texto (nombre o celular)  ?status=ENTREGADO|CANCELADO  ?from=2026-11-01  ?to=2026-11-09  ?limit=100  ?offset=0
router.get('/admin/orders/history', soloAdmin, asyncH(async (req, res) => {
  const where = [];
  const params = [];
  const add = (valor) => { params.push(valor); return `$${params.length}`; };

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
    if (!esFecha(String(req.query.from))) return error(res, 400, 'La fecha "from" debe ser AAAA-MM-DD.');
    where.push(`p.creado_en >= (${add(req.query.from)}::date)::timestamp at time zone ${add(TZ)}`);
  }
  if (req.query.to) {
    if (!esFecha(String(req.query.to))) return error(res, 400, 'La fecha "to" debe ser AAAA-MM-DD.');
    where.push(`p.creado_en < ((${add(req.query.to)}::date + 1))::timestamp at time zone ${add(TZ)}`);
  }

  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 300);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

  const { rows } = await pool.query(
    `${SELECT_PEDIDOS} where ${where.join(' and ')} group by p.id
      order by p.creado_en desc, p.id desc limit ${limit} offset ${offset}`,
    params);
  res.json(rows.map(aPedido));
}));

module.exports = router;
