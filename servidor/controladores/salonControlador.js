// Panel del salón y alertas del administrador.
const pool = require('../config/db');
const { ROLES } = require('../config/roles');
const negocio = require('../modelos/negocio');
const { EN_COCINA: ACTIVOS } = require('../modelos/pedido');

// Todo lo que necesita el mesero en una sola consulta.
async function verSalon(req, res) {
  const cfg = await negocio.leerTodo();
  const mios = req.rol === ROLES.MESERO ? req.uid : null; // el mesero ve sus mesas; cajero y admin ven todas
  const filtroMesa = '(m.mesero_id = $1 or $1::int is null)';

  const llamados = await pool.query(
    `select l.id, l.numero_mesa, l.tipo, l.creado_en, m.zona,
            coalesce((select sum(p.total) from pedidos p where p.tipo = 'mesa' and p.numero_mesa = l.numero_mesa and p.estado = any($2::text[])), 0) as subtotal
       from llamados l left join mesas m on m.numero = l.numero_mesa
      where l.estado = 'PENDIENTE' and ${filtroMesa} order by l.creado_en`,
    [mios, ACTIVOS],
  );

  const pedidos = await pool.query(
    `select p.id, p.numero_mesa, p.estado, p.servido_en, p.actualizado_en, p.creado_en, m.zona,
            exists (select 1 from pedidos q where q.tipo = 'mesa' and q.numero_mesa = p.numero_mesa and q.id < p.id and q.estado = any($2::text[])) as agregado,
            coalesce(json_agg(json_build_object('name', d.nombre_producto, 'quantity', d.cantidad, 'imageUrl', pr.imagen_url) order by d.id)
                     filter (where d.id is not null), '[]'::json) as items
       from pedidos p
       left join mesas m on m.numero = p.numero_mesa
       left join detalle_pedido d on d.pedido_id = p.id
       left join productos pr on pr.id = d.producto_id
      where p.tipo = 'mesa' and p.estado in ('RECIBIDO','EN_PREPARACION','LISTO') and p.servido_en is null and ${filtroMesa}
      group by p.id, m.zona order by p.actualizado_en`,
    [mios, ACTIVOS],
  );

  const mesas = await pool.query(
    `select m.numero, m.zona, m.capacidad,
            (select count(*) from pedidos p where p.tipo = 'mesa' and p.numero_mesa = m.numero and p.estado = any($2::text[])) as activos
       from mesas m where m.activa = true and ${filtroMesa} order by m.numero`,
    [mios, ACTIVOS],
  );

  const recoger = await pool.query(
    "select count(*)::int as n from pedidos where tipo in ('recoger','domicilio') and estado in ('RECIBIDO','EN_PREPARACION','LISTO','EN_CAMINO')",
  );

  const ahora = Date.now();
  const mins = (d) => Math.max(0, Math.round((ahora - new Date(d).getTime()) / 60000));
  const paraServir = pedidos.rows.filter((p) => p.estado === 'LISTO');
  const enCamino = pedidos.rows.filter((p) => p.estado !== 'LISTO');
  const t = (sub) => negocio.totales(sub, cfg.impuestos);

  res.json({
    calls: llamados.rows.map((l) => ({
      id: l.id,
      table: l.numero_mesa,
      type: l.tipo,
      zone: l.zona,
      minutes: mins(l.creado_en),
      total: l.tipo === 'cuenta' ? t(l.subtotal).total : null,
    })),
    toServe: paraServir.map((p) => ({
      orderId: p.id,
      added: p.agregado,
      table: p.numero_mesa,
      zone: p.zona,
      minutes: mins(p.actualizado_en),
      items: p.items,
    })),
    coming: enCamino.map((p) => ({
      orderId: p.id,
      added: p.agregado,
      table: p.numero_mesa,
      zone: p.zona,
      status: p.estado,
      minutes: mins(p.creado_en),
      items: p.items,
    })),
    tables: mesas.rows.map((m) => ({
      number: m.numero,
      zone: m.zona,
      capacity: m.capacidad,
      occupied: Number(m.activos) > 0,
    })),
    pickupAndDelivery: recoger.rows[0].n,
  });
}

async function verAlertas(req, res) {
  const out = [];

  const tarde = await pool.query(
    `select id, tipo, numero_mesa, estado, extract(epoch from (now() - creado_en)) / 60 as mins
       from pedidos where estado in ('RECIBIDO','EN_PREPARACION') and creado_en < now() - interval '20 minutes' order by creado_en`,
  );

  for (const p of tarde.rows) {
    out.push({
      id: `late-${p.id}`,
      kind: 'urgent',
      category: 'cocina',
      title: `Pedido #${p.id} demorado`,
      detail: `${p.tipo === 'mesa' ? `Mesa ${p.numero_mesa}` : p.tipo === 'domicilio' ? 'Domicilio' : 'Para recoger'} · ${Math.round(p.mins)} min`,
      minutes: Math.round(p.mins),
      orderId: p.id,
    });
  }

  const llam = await pool.query(
    "select id, numero_mesa, tipo, extract(epoch from (now() - creado_en)) / 60 as mins from llamados where estado = 'PENDIENTE' order by creado_en",
  );

  for (const l of llam.rows) {
    out.push({
      id: `call-${l.id}`,
      kind: Number(l.mins) > 3 ? 'urgent' : 'info',
      category: 'clientes',
      title:
        l.tipo === 'cuenta'
          ? `Mesa ${l.numero_mesa} pide la cuenta`
          : `Mesa ${l.numero_mesa} llama al mesero`,
      detail: `Hace ${Math.round(l.mins)} min`,
      minutes: Math.round(l.mins),
    });
  }

  const res2 = await pool.query(
    "select id, nombre, personas, hora from reservas where fecha = current_date and estado = 'SIN_CONFIRMAR' order by hora",
  );

  for (const r of res2.rows) {
    out.push({
      id: `res-${r.id}`,
      kind: 'info',
      category: 'clientes',
      title: `Reserva de ${r.personas} personas a las ${String(r.hora).slice(0, 5)}`,
      detail: `Falta confirmar con ${r.nombre}`,
      minutes: 0,
    });
  }

  const j = await pool.query('select id from jornadas where cerrada_en is null');

  if (!j.rowCount)
    out.push({
      id: 'closed',
      kind: 'info',
      category: 'caja',
      title: 'El restaurante está cerrado',
      detail: 'Abre el turno para recibir pedidos.',
      minutes: 0,
    });

  res.json(out);
}

module.exports = { verSalon, verAlertas };
