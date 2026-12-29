// Modelo de pedido: estados, consultas y cálculo de las líneas.
const pool = require('../config/db');
const { ROLES } = require('../config/roles');
const { ADICION, revisarEleccion } = require('./opciones');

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
  location:
    r.lat !== null && r.lat !== undefined && r.lng !== null
      ? { lat: Number(r.lat), lng: Number(r.lng) }
      : null,
  createdAt: r.creado_en.getTime(),
  updatedAt: r.actualizado_en.getTime(),
  items: r.items.map((i) => ({
    lineId: i.lineId,
    productId: i.productId,
    name: i.name,
    price: Number(i.price),
    quantity: i.quantity,
    category: i.category || null,
    custom:
      i.custom &&
      ((i.custom.remove || []).length || (i.custom.choices || []).length || i.custom.note)
        ? i.custom
        : null,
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

// Adiciones del menú que están disponibles, con su precio.
async function catalogoAdiciones(db) {
  const { rows } = await db.query(
    "select titulo, precio from productos where disponible = true and categoria ~* 'adici|extra'",
  );
  return rows;
}

// Lee los productos pedidos y arma cada línea con su personalización y su precio (siempre desde la base).
// items: [{ productId, quantity, remove?: [..], choices?: [{ group, option }] }]
async function prepararLineas(db, items, reglas) {
  if (!Array.isArray(items) || !items.length || items.length > 50)
    return { fallo: [400, 'El pedido no tiene productos.'] };

  for (const it of items) {
    const pid = Number(it?.productId);
    const qty = Number(it?.quantity);

    if (!Number.isInteger(pid) || !Number.isInteger(qty) || qty < 1 || qty > 99)
      return { fallo: [400, 'Hay un producto o cantidad no válida.'] };
  }

  const ids = [...new Set(items.map((it) => Number(it.productId)))];

  const { rows: prods } = await db.query(
    'select id, titulo, descripcion, precio, opciones from productos where id = any($1::int[]) and disponible = true',
    [ids],
  );

  if (prods.length !== ids.length)
    return { fallo: [409, 'Algún producto ya no está disponible. Actualiza el menú.'] };

  const conAdiciones = items.some(
    (it) => Array.isArray(it.choices) && it.choices.some((c) => c?.group === ADICION),
  );
  const adiciones = conAdiciones ? await catalogoAdiciones(db) : [];
  const porClave = new Map();

  for (const it of items) {
    const p = prods.find((x) => x.id === Number(it.productId));
    const e = revisarEleccion(p, it, { ...reglas, adiciones });
    if (e.fallo) return { fallo: [400, e.fallo] };
    const previa = porClave.get(e.clave);

    if (previa) {
      previa.cantidad = Math.min(99, previa.cantidad + Number(it.quantity));
      continue;
    }

    porClave.set(e.clave, {
      id: p.id,
      nombre: p.titulo,
      cantidad: Number(it.quantity),
      precio: Math.round(Number(p.precio) * 100 + e.extra * 100) / 100,
      personalizacion:
        e.remove.length || e.choices.length || e.note
          ? { remove: e.remove, choices: e.choices, ...(e.note ? { note: e.note } : {}) }
          : null,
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
      [
        pedidoId,
        l.id,
        l.nombre,
        l.cantidad,
        l.precio,
        l.personalizacion ? JSON.stringify(l.personalizacion) : null,
      ],
    );
  }
}

async function obtenerPedido(id) {
  const { rows } = await pool.query(`${SELECT_PEDIDOS} where p.id = $1 group by p.id`, [id]);
  return rows.length ? aPedido(rows[0]) : null;
}

// Cocina solo ve pedidos activos. El cajero ve además los entregados/cancelados de la jornada abierta.
// El historial completo es del administrador.
const puedeVer = (rol, estado) =>
  rol === ROLES.ADMIN || rol === ROLES.CAJERO || rol === ROLES.MESERO || EN_COCINA.includes(estado);

module.exports = {
  TZ,
  EN_COCINA,
  ACTIVOS,
  CERRADOS,
  TRANSICIONES,
  SELECT_PEDIDOS,
  aPedido,
  quienSoy,
  catalogoAdiciones,
  prepararLineas,
  guardarLineas,
  obtenerPedido,
  puedeVer,
};
