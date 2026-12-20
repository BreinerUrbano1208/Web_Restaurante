// Salón: llamados desde la mesa, panel "Mi salón", reservas, avisos del administrador y datos del negocio.
const express = require('express');
const pool = require('./db');
const { METODOS_PAGO, celularColombiano, error, asyncH, limitador } = require('./helpers');
const { soloAdmin, salon, soloCliente, personal, cocinaAdmin, ROLES } = require('./auth');
const negocio = require('./negocio');
const push = require('./push');

const router = express.Router();
const ACTIVOS = ['RECIBIDO', 'EN_PREPARACION', 'LISTO'];
const limiteLlamados = limitador(20, 10 * 60 * 1000, 'Ya avisamos al mesero. Espera un momento.');

const parseId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const texto = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

const punto = (i) => (Number.isFinite(i.lat) && Number.isFinite(i.lng) ? { lat: i.lat, lng: i.lng } : null);
const vista = (c) => ({
  info: { name: c.info.name, city: c.info.city, whatsapp: c.info.whatsapp, address: c.info.address, location: punto(c.info) },
  taxes: { incEnabled: c.impuestos.incEnabled, incRate: c.impuestos.incRate },
  paymentMethods: c.medios,
  schedule: c.horario,
  orderTypes: c.tipos,
  delivery: { fee: c.domicilios.valor, minimum: c.domicilios.minimo, minutes: c.domicilios.minutos },
});

// ---------- Datos públicos del negocio ----------
router.get('/business', asyncH(async (req, res) => {
  const cfg = await negocio.leerTodo();
  const j = await pool.query('select abierta_en from jornadas where cerrada_en is null');
  const abierta = j.rowCount > 0;
  res.json({
    name: cfg.info.name, city: cfg.info.city, whatsapp: cfg.info.whatsapp, address: cfg.info.address, location: punto(cfg.info),
    hours: negocio.textoHorario(cfg),
    // open: la jornada está abierta (lo que ve el personal). online: además está dentro del horario (lo que ve el cliente).
    open: abierta, online: abierta && negocio.dentroDeHorario(cfg.horario),
    incEnabled: cfg.impuestos.incEnabled, incRate: cfg.impuestos.incRate,
    tipEnabled: false, tipRate: 0,
    paymentMethods: cfg.medios,
    // Horario de la semana para la página del local (null si el administrador no lo usa).
    schedule: cfg.horario.usar ? cfg.horario.dias : null,
    orderTypes: cfg.tipos,
    delivery: { fee: cfg.domicilios.valor, minimum: cfg.domicilios.minimo, minutes: cfg.domicilios.minutos },
  });
}));

// ---------- Administrador: configuración completa ----------
router.get('/admin/business', soloAdmin, asyncH(async (req, res) => {
  res.json(vista(await negocio.leerTodo()));
}));

router.put('/admin/business', soloAdmin, asyncH(async (req, res) => {
  const b = req.body || {};
  const guardar = (clave, valor) => pool.query(
    `insert into negocio (clave, valor) values ($1, $2::jsonb)
     on conflict (clave) do update set valor = $2::jsonb, actualizado_en = now()`, [clave, JSON.stringify(valor)]);
  const actual = await negocio.leerTodo();

  if (b.info !== undefined) {
    const i = b.info || {};
    const nuevo = { ...actual.info };
    if (i.name !== undefined) { nuevo.name = texto(i.name, 60); if (nuevo.name.length < 2) return error(res, 400, 'Escribe el nombre del negocio.'); }
    if (i.city !== undefined) nuevo.city = texto(i.city, 60);
    if (i.address !== undefined) nuevo.address = texto(i.address, 120);
    if (i.location !== undefined) {
      if (i.location === null) { nuevo.lat = null; nuevo.lng = null; } else {
        const lat = Number(i.location?.lat);
        const lng = Number(i.location?.lng);
        // Solo dentro de Colombia, igual que la ubicación de los domicilios.
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -5 || lat > 14 || lng < -82 || lng > -66) {
          return error(res, 400, 'La ubicación marcada en el mapa no es válida.');
        }
        nuevo.lat = Math.round(lat * 1e6) / 1e6;
        nuevo.lng = Math.round(lng * 1e6) / 1e6;
      }
    }
    if (i.whatsapp !== undefined) {
      const w = texto(i.whatsapp, 30);
      if (w && !celularColombiano(w)) return error(res, 400, 'Escribe un celular colombiano válido para WhatsApp.');
      nuevo.whatsapp = w ? `57${celularColombiano(w)}` : '';
    }
    await guardar('info', nuevo);
  }
  if (b.taxes !== undefined) {
    const t = b.taxes || {};
    const nuevo = { ...actual.impuestos };
    for (const k of ['incEnabled', 'electronicInvoice']) {
      if (t[k] !== undefined) { if (typeof t[k] !== 'boolean') return error(res, 400, `${k} debe ser verdadero o falso.`); nuevo[k] = t[k]; }
    }
    if (t.incRate !== undefined) {
      const r = Number(t.incRate);
      if (!Number.isFinite(r) || r < 0 || r > 30) return error(res, 400, 'La tarifa del impuesto debe estar entre 0 y 30 %.');
      nuevo.incRate = r;
    }
    nuevo.tipEnabled = false;
    nuevo.tipRate = 0;
    await guardar('impuestos', nuevo);
  }
  if (b.paymentMethods !== undefined) {
    const m = Array.isArray(b.paymentMethods) ? [...new Set(b.paymentMethods.map((x) => String(x).toUpperCase()))] : null;
    if (!m || !m.length || m.some((x) => !METODOS_PAGO.includes(x))) return error(res, 400, 'Elige al menos un medio de pago válido.');
    await guardar('medios', m);
  }
  if (b.schedule !== undefined) {
    const h = negocio.revisarHorario(b.schedule);
    if (h.fallo) return error(res, 400, h.fallo);
    await guardar('horario', h.horario);
  }
  if (b.orderTypes !== undefined) {
    const o = b.orderTypes || {};
    if (typeof o.recoger !== 'boolean' || typeof o.domicilio !== 'boolean') return error(res, 400, 'Los tipos de pedido no son válidos.');
    await guardar('tipos', { recoger: o.recoger, domicilio: o.domicilio });
  }
  if (b.delivery !== undefined) {
    const d = b.delivery || {};
    const valor = Number(d.fee);
    const minimo = Number(d.minimum);
    const minutos = Number(d.minutes);
    if (!Number.isFinite(valor) || valor < 0 || valor > 100000) return error(res, 400, 'El valor del domicilio debe estar entre $0 y $100.000.');
    if (!Number.isFinite(minimo) || minimo < 0 || minimo > 1000000) return error(res, 400, 'El pedido mínimo no es válido.');
    if (!Number.isInteger(minutos) || minutos < 5 || minutos > 180) return error(res, 400, 'El tiempo de entrega debe estar entre 5 y 180 minutos.');
    await guardar('domicilios', { valor: Math.round(valor), minimo: Math.round(minimo), minutos });
  }
  res.json(vista(await negocio.leerTodo()));
}));

// ---------- Cliente: llamar mesero / pedir cuenta ----------
router.post('/table-calls', soloCliente, limiteLlamados, asyncH(async (req, res) => {
  const mesa = Number(req.body?.tableNumber);
  const tipo = req.body?.type;
  if (!Number.isInteger(mesa) || mesa < 1 || mesa > 200) return error(res, 400, 'Mesa no válida.');
  if (!['mesero', 'cuenta'].includes(tipo)) return error(res, 400, 'Elige llamar al mesero o pedir la cuenta.');
  const tiene = await pool.query(
    `select 1 from pedidos where tipo = 'mesa' and numero_mesa = $1 and usuario_id = $2 and estado = any($3::text[]) limit 1`,
    [mesa, req.uid, ACTIVOS]);
  if (!tiene.rowCount) return error(res, 409, 'Primero haz un pedido en esta mesa.');
  const ya = await pool.query(
    "select id from llamados where numero_mesa = $1 and tipo = $2 and estado = 'PENDIENTE'", [mesa, tipo]);
  if (ya.rowCount) return res.json({ id: ya.rows[0].id, already: true });
  const { rows } = await pool.query(
    'insert into llamados (numero_mesa, tipo, usuario_id) values ($1, $2, $3) returning id', [mesa, tipo, req.uid]);
  res.status(201).json({ id: rows[0].id, already: false });
  const m = await pool.query('select mesero_id from mesas where numero = $1', [mesa]);
  const titulo = tipo === 'cuenta' ? `Mesa ${mesa} pide la cuenta` : `Mesa ${mesa} te llama`;
  if (m.rows[0]?.mesero_id) push.avisarUsuario(m.rows[0].mesero_id, { titulo, texto: 'Toca para abrir Mi salón.', datos: { tipo: 'llamado' } });
  push.avisarRoles([ROLES.CAJERO, ROLES.ADMIN], { titulo, texto: 'Toca para abrir Mi salón.', datos: { tipo: 'llamado' } });
}));

// Los llamados pendientes de la mesa (para que el cliente vea que ya avisó).
router.get('/table-calls', soloCliente, asyncH(async (req, res) => {
  const mesa = Number(req.query.table);
  const { rows } = await pool.query(
    "select id, tipo from llamados where numero_mesa = $1 and estado = 'PENDIENTE' and usuario_id = $2", [mesa, req.uid]);
  res.json(rows.map((r) => ({ id: r.id, type: r.tipo })));
}));

// ---------- Salón: panel "Mi salón" ----------
// Todo lo que necesita el mesero en una sola consulta.
router.get('/salon', salon, asyncH(async (req, res) => {
  const cfg = await negocio.leerTodo();
  const mios = req.rol === ROLES.MESERO ? req.uid : null; // el mesero ve sus mesas; cajero y admin ven todas
  const filtroMesa = '(m.mesero_id = $1 or $1::int is null)';

  const llamados = await pool.query(
    `select l.id, l.numero_mesa, l.tipo, l.creado_en, m.zona,
            coalesce((select sum(p.total) from pedidos p where p.tipo = 'mesa' and p.numero_mesa = l.numero_mesa and p.estado = any($2::text[])), 0) as subtotal
       from llamados l left join mesas m on m.numero = l.numero_mesa
      where l.estado = 'PENDIENTE' and ${filtroMesa} order by l.creado_en`, [mios, ACTIVOS]);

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
      group by p.id, m.zona order by p.actualizado_en`, [mios, ACTIVOS]);

  const mesas = await pool.query(
    `select m.numero, m.zona, m.capacidad,
            (select count(*) from pedidos p where p.tipo = 'mesa' and p.numero_mesa = m.numero and p.estado = any($2::text[])) as activos
       from mesas m where m.activa = true and ${filtroMesa} order by m.numero`, [mios, ACTIVOS]);

  const recoger = await pool.query(
    "select count(*)::int as n from pedidos where tipo in ('recoger','domicilio') and estado in ('RECIBIDO','EN_PREPARACION','LISTO','EN_CAMINO')");

  const ahora = Date.now();
  const mins = (d) => Math.max(0, Math.round((ahora - new Date(d).getTime()) / 60000));
  const paraServir = pedidos.rows.filter((p) => p.estado === 'LISTO');
  const enCamino = pedidos.rows.filter((p) => p.estado !== 'LISTO');
  const t = (sub) => negocio.totales(sub, cfg.impuestos);

  res.json({
    calls: llamados.rows.map((l) => ({
      id: l.id, table: l.numero_mesa, type: l.tipo, zone: l.zona, minutes: mins(l.creado_en),
      total: l.tipo === 'cuenta' ? t(l.subtotal).total : null,
    })),
    toServe: paraServir.map((p) => ({ orderId: p.id, added: p.agregado, table: p.numero_mesa, zone: p.zona, minutes: mins(p.actualizado_en), items: p.items })),
    coming: enCamino.map((p) => ({ orderId: p.id, added: p.agregado, table: p.numero_mesa, zone: p.zona, status: p.estado, minutes: mins(p.creado_en), items: p.items })),
    tables: mesas.rows.map((m) => ({ number: m.numero, zone: m.zona, capacity: m.capacidad, occupied: Number(m.activos) > 0 })),
    pickupAndDelivery: recoger.rows[0].n,
  });
}));

router.post('/calls/:id/attend', salon, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const r = await pool.query(
    "update llamados set estado = 'ATENDIDO', atendido_en = now() where id = $1 and estado = 'PENDIENTE' returning usuario_id, tipo", [id]);
  if (!r.rowCount) return error(res, 409, 'Este llamado ya se atendió.');
  res.json({ ok: true });
  push.avisarUsuario(r.rows[0].usuario_id, {
    titulo: r.rows[0].tipo === 'cuenta' ? 'Ya te llevamos la cuenta' : 'Ya vamos a tu mesa',
    texto: r.rows[0].tipo === 'cuenta' ? 'Un mesero va con tu cuenta.' : 'Un mesero va para tu mesa.', datos: { tipo: 'llamado' } });
}));

// ---------- Reservas ----------
const soloFecha = (f) => {
  if (f instanceof Date) {
    const p = (n) => String(n).padStart(2, '0');
    return `${f.getFullYear()}-${p(f.getMonth() + 1)}-${p(f.getDate())}`;
  }
  return String(f).slice(0, 10);
};
const aReserva = (r) => ({
  id: r.id, name: r.nombre, phone: r.celular, people: r.personas,
  date: soloFecha(r.fecha), time: String(r.hora).slice(0, 5), tables: r.mesas, status: r.estado, note: r.nota,
});

function validarReserva(b, parcial) {
  const out = {};
  if (!parcial || b.name !== undefined) { const n = texto(b.name, 60); if (n.length < 2) return { fallo: 'Escribe el nombre de la reserva.' }; out.nombre = n; }
  if (b.phone !== undefined) {
    const p = texto(b.phone, 30);
    if (p && !celularColombiano(p)) return { fallo: 'Celular colombiano no válido.' };
    out.celular = p ? celularColombiano(p) : '';
  }
  if (!parcial || b.people !== undefined) { const n = Number(b.people); if (!Number.isInteger(n) || n < 1 || n > 100) return { fallo: 'Personas: entre 1 y 100.' }; out.personas = n; }
  if (!parcial || b.date !== undefined) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date))) return { fallo: 'Fecha no válida (AAAA-MM-DD).' }; out.fecha = b.date; }
  if (!parcial || b.time !== undefined) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.time))) return { fallo: 'Hora no válida (HH:MM).' }; out.hora = b.time; }
  if (b.tables !== undefined) {
    if (!Array.isArray(b.tables) || b.tables.some((x) => !Number.isInteger(x) || x < 1 || x > 200)) return { fallo: 'Mesas no válidas.' };
    out.mesas = b.tables;
  }
  if (b.status !== undefined) { if (!['SIN_CONFIRMAR', 'CONFIRMADA', 'CANCELADA'].includes(b.status)) return { fallo: 'Estado no válido.' }; out.estado = b.status; }
  if (b.note !== undefined) out.nota = texto(b.note, 200) || null;
  return { out };
}

router.get('/reservations', salon, asyncH(async (req, res) => {
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')) ? req.query.date : null;
  const { rows } = fecha
    ? await pool.query("select * from reservas where fecha = $1 and estado <> 'CANCELADA' order by hora", [fecha])
    : await pool.query("select * from reservas where fecha >= current_date and estado <> 'CANCELADA' order by fecha, hora limit 200");
  res.json(rows.map(aReserva));
}));

router.post('/reservations', salon, asyncH(async (req, res) => {
  const { fallo, out } = validarReserva(req.body || {}, false);
  if (fallo) return error(res, 400, fallo);
  const cols = Object.keys(out);
  const { rows } = await pool.query(
    `insert into reservas (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning *`, cols.map((c) => out[c]));
  res.status(201).json(aReserva(rows[0]));
}));

router.put('/reservations/:id', salon, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const { fallo, out } = validarReserva(req.body || {}, true);
  if (fallo) return error(res, 400, fallo);
  const cols = Object.keys(out);
  if (!cols.length) return error(res, 400, 'No hay nada que cambiar.');
  const { rows } = await pool.query(
    `update reservas set ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} where id = $1 returning *`, [id, ...cols.map((c) => out[c])]);
  if (!rows.length) return error(res, 404, 'Reserva no encontrada.');
  res.json(aReserva(rows[0]));
}));

// ---------- Cocina: timbre para llamar al mesero ----------
// Cocina (o el administrador) toca el timbre y les suena a meseros, cajeros y administrador.
// Vive solo en memoria unos minutos: es un aviso del momento, no un registro.
const TIMBRE_DURA_MS = 10 * 60 * 1000;
let timbres = [];
let ultimoTimbre = 0;
const recientes = () => { timbres = timbres.filter((t) => Date.now() - t.at < TIMBRE_DURA_MS); return timbres; };

router.post('/kitchen-calls', cocinaAdmin, asyncH(async (req, res) => {
  const motivo = texto(req.body?.reason, 80);
  // Si alguien ya tocó hace menos de 8 segundos, no se repite (evita el doble toque).
  const ultimo = recientes().at(-1);
  if (ultimo && Date.now() - ultimo.at < 8000) return res.json({ ...ultimo, already: true });
  const u = await pool.query('select nombre from usuarios where id = $1', [req.uid]);
  const t = { id: ++ultimoTimbre, at: Date.now(), by: u.rows[0]?.nombre || 'Cocina', reason: motivo || null };
  timbres.push(t);
  res.status(201).json({ ...t, already: false });
  push.avisarRoles([ROLES.MESERO, ROLES.CAJERO, ROLES.ADMIN],
    { titulo: 'Cocina te llama', texto: motivo || 'Pasa por la cocina, por favor.', datos: { tipo: 'cocina' } });
}));

// Los timbres de los últimos minutos (la web del personal los revisa cada pocos segundos).
router.get('/kitchen-calls', personal, asyncH(async (req, res) => {
  res.json(recientes());
}));

// ---------- Administrador: avisos (se calculan al consultar) ----------
router.get('/admin/alerts', soloAdmin, asyncH(async (req, res) => {
  const out = [];
  const tarde = await pool.query(
    `select id, tipo, numero_mesa, estado, extract(epoch from (now() - creado_en)) / 60 as mins
       from pedidos where estado in ('RECIBIDO','EN_PREPARACION') and creado_en < now() - interval '20 minutes' order by creado_en`);
  for (const p of tarde.rows) {
    out.push({ id: `late-${p.id}`, kind: 'urgent', category: 'cocina', title: `Pedido #${p.id} demorado`,
      detail: `${p.tipo === 'mesa' ? `Mesa ${p.numero_mesa}` : p.tipo === 'domicilio' ? 'Domicilio' : 'Para recoger'} · ${Math.round(p.mins)} min`,
      minutes: Math.round(p.mins), orderId: p.id });
  }
  const llam = await pool.query(
    "select id, numero_mesa, tipo, extract(epoch from (now() - creado_en)) / 60 as mins from llamados where estado = 'PENDIENTE' order by creado_en");
  for (const l of llam.rows) {
    out.push({ id: `call-${l.id}`, kind: Number(l.mins) > 3 ? 'urgent' : 'info', category: 'clientes',
      title: l.tipo === 'cuenta' ? `Mesa ${l.numero_mesa} pide la cuenta` : `Mesa ${l.numero_mesa} llama al mesero`,
      detail: `Hace ${Math.round(l.mins)} min`, minutes: Math.round(l.mins) });
  }
  const res2 = await pool.query(
    "select id, nombre, personas, hora from reservas where fecha = current_date and estado = 'SIN_CONFIRMAR' order by hora");
  for (const r of res2.rows) {
    out.push({ id: `res-${r.id}`, kind: 'info', category: 'clientes', title: `Reserva de ${r.personas} personas a las ${String(r.hora).slice(0, 5)}`,
      detail: `Falta confirmar con ${r.nombre}`, minutes: 0 });
  }
  const j = await pool.query('select id from jornadas where cerrada_en is null');
  if (!j.rowCount) out.push({ id: 'closed', kind: 'info', category: 'caja', title: 'El restaurante está cerrado', detail: 'Abre el turno para recibir pedidos.', minutes: 0 });
  res.json(out);
}));

module.exports = router;
