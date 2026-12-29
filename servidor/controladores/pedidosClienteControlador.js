// Pedidos: lo que hace el cliente.
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { ROLES } = require('../config/roles');
const negocio = require('../modelos/negocio');
const {
  prepararLineas,
  guardarLineas,
  obtenerPedido,
  SELECT_PEDIDOS,
  aPedido,
} = require('../modelos/pedido');
const push = require('../servicios/avisos');
const { error } = require('../utilidades/respuestas');
const { celularColombiano, METODOS_PAGO, parseId } = require('../utilidades/validaciones');

// Para pedir hay que tener cuenta (sesión de cliente).
async function crearPedido(req, res) {
  const b = req.body || {};

  const nombre = typeof b.customerName === 'string' ? b.customerName.trim() : '';

  if (nombre.length < 2 || nombre.length > 60)
    return error(res, 400, 'Escribe tu nombre (entre 2 y 60 letras).');

  const celular = celularColombiano(b.phone);

  if (!celular)
    return error(res, 400, 'Escribe un celular colombiano válido (10 números, empieza por 3).');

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

    if (direccion.length < 5 || direccion.length > 120)
      return error(res, 400, 'Escribe la dirección de entrega (mínimo 5 letras).');

    if (barrio.length < 2 || barrio.length > 80)
      return error(res, 400, 'Escribe el barrio o conjunto.');
  }

  // Punto marcado en el mapa (opcional). Solo se acepta dentro de Colombia.
  let lat = null;
  let lng = null;

  if (b.type === 'domicilio' && b.location !== undefined && b.location !== null) {
    lat = Number(b.location?.lat);
    lng = Number(b.location?.lng);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -5 ||
      lat > 14 ||
      lng < -82 ||
      lng > -66
    ) {
      return error(res, 400, 'La ubicación marcada en el mapa no es válida.');
    }
  }

  const metodo =
    b.paymentMethod === undefined || b.paymentMethod === null
      ? 'EFECTIVO'
      : String(b.paymentMethod).toUpperCase();
  if (!METODOS_PAGO.includes(metodo)) return error(res, 400, 'Elige un método de pago válido.');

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
      return error(res, 409, 'El restaurante está cerrado. Intenta más tarde.');
    }

    const jornadaId = jor.rows[0].id;

    // Lo que el administrador dejó en Configuración: tipos de pedido y horario de la tienda en línea.
    const cfg = await negocio.leerTodo(client);

    if (b.type !== 'mesa') {
      if (cfg.tipos[b.type] === false) {
        await client.query('rollback');

        return error(
          res,
          409,
          b.type === 'domicilio'
            ? 'Hoy no estamos recibiendo domicilios.'
            : 'Hoy no estamos recibiendo pedidos para llevar.',
        );
      }

      if (!negocio.dentroDeHorario(cfg.horario)) {
        await client.query('rollback');
        const h = negocio.textoHorario(cfg);

        return error(
          res,
          409,
          `Ya no estamos recibiendo pedidos en línea.${h ? ` Horario: ${h}${h.endsWith('.') ? '' : '.'}` : ''}`,
        );
      }
    }

    let meseroNombre = null;

    if (mesa !== null) {
      const m = await client.query(
        'select (select nombre from usuarios u where u.id = mesas.mesero_id) as mesero from mesas where numero = $1 and activa = true',
        [mesa],
      );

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

      return error(
        res,
        400,
        `El pedido mínimo para domicilio es $${minimo.toLocaleString('es-CO')}.`,
      );
    }

    const ped = await client.query(
      `insert into pedidos (nombre_cliente, celular, tipo, numero_mesa, direccion, barrio, observaciones, total, estado, metodo_pago,
                            jornada_id, usuario_id, mesero_nombre, lat, lng)
       values ($1,$2,$3,$4,$5,$6,$7,$8,'RECIBIDO',$9,$10,$11,$12,$13,$14) returning id`,
      [
        nombre,
        celular,
        b.type,
        mesa,
        direccion,
        barrio,
        nota,
        total,
        metodo,
        jornadaId,
        req.uid,
        meseroNombre,
        lat,
        lng,
      ],
    );
    const pedidoId = ped.rows[0].id;
    await guardarLineas(client, pedidoId, prep.lineas);

    await client.query('commit');
    res.status(201).json({ id: pedidoId, total, status: 'RECIBIDO' });
    const etiqueta = b.type === 'domicilio' ? 'a domicilio' : 'para recoger';
    const etiquetaFinal = b.type === 'mesa' ? `en la mesa ${mesa}` : etiqueta;

    push.avisarRoles([ROLES.CAJERO, ROLES.ADMIN, ROLES.MESERO], {
      titulo: `Nuevo pedido ${etiquetaFinal}`,
      texto: `#${pedidoId} de ${nombre} · $${total.toLocaleString('es-CO')}`,
      datos: { tipo: 'nuevo', pedidoId },
    });

    push.avisarRoles([ROLES.COCINA], {
      titulo: 'Nuevo pedido en cocina',
      texto: `#${pedidoId} ${etiquetaFinal}`,
      datos: { tipo: 'nuevo', pedidoId },
    });
    push.avisarEstadoCliente(req.uid, pedidoId, 'RECIBIDO');
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// ¿La petición trae la sesión del cliente dueño del pedido? (el teléfono del repartidor solo se le muestra a él)
function esDueno(req, usuarioId) {
  try {
    const h = req.headers.authorization || '';
    if (!h.startsWith('Bearer ') || !usuarioId) return false;
    const d = jwt.verify(h.slice(7), process.env.JWT_SECRET);
    return d.rol === ROLES.CLIENTE && d.uid === usuarioId;
  } catch {
    return false;
  }
}

// Para "Mi pedido": estado, tipo, total y productos. No expone nombre, celular ni dirección.
async function verEstado(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const p = await obtenerPedido(id);
  if (!p) return error(res, 404, 'Pedido no encontrado.');

  const dueno = esDueno(
    req,
    (await pool.query('select usuario_id from pedidos where id = $1', [id])).rows[0]?.usuario_id,
  );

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
    items: p.items.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      price: i.price,
      custom: i.custom,
    })),
  });
}

// Mis pedidos (cliente con sesión): los más recientes primero.
async function misPedidos(req, res) {
  const { rows } = await pool.query(
    `${SELECT_PEDIDOS} where p.usuario_id = $1 group by p.id order by p.id desc limit 50`,
    [req.uid],
  );
  res.json(rows.map(aPedido));
}

module.exports = { crearPedido, verEstado, misPedidos };
