// Datos y configuración del negocio.
const pool = require('../config/db');
const negocio = require('../modelos/negocio');
const { error } = require('../utilidades/respuestas');
const { texto, celularColombiano, METODOS_PAGO } = require('../utilidades/validaciones');

const punto = (i) =>
  Number.isFinite(i.lat) && Number.isFinite(i.lng) ? { lat: i.lat, lng: i.lng } : null;

const vista = (c) => ({
  info: {
    name: c.info.name,
    city: c.info.city,
    whatsapp: c.info.whatsapp,
    address: c.info.address,
    location: punto(c.info),
  },
  taxes: { incEnabled: c.impuestos.incEnabled, incRate: c.impuestos.incRate },
  paymentMethods: c.medios,
  schedule: c.horario,
  orderTypes: c.tipos,
  delivery: {
    fee: c.domicilios.valor,
    minimum: c.domicilios.minimo,
    minutes: c.domicilios.minutos,
  },
});

async function verNegocio(req, res) {
  const cfg = await negocio.leerTodo();
  const j = await pool.query('select abierta_en from jornadas where cerrada_en is null');
  const abierta = j.rowCount > 0;

  res.json({
    name: cfg.info.name,
    city: cfg.info.city,
    whatsapp: cfg.info.whatsapp,
    address: cfg.info.address,
    location: punto(cfg.info),
    hours: negocio.textoHorario(cfg),
    // open: la jornada está abierta (lo que ve el personal). online: además está dentro del horario (lo que ve el cliente).
    open: abierta,
    online: abierta && negocio.dentroDeHorario(cfg.horario),
    incEnabled: cfg.impuestos.incEnabled,
    incRate: cfg.impuestos.incRate,
    tipEnabled: false,
    tipRate: 0,
    paymentMethods: cfg.medios,
    // Horario de la semana para la página del local (null si el administrador no lo usa).
    schedule: cfg.horario.usar ? cfg.horario.dias : null,
    orderTypes: cfg.tipos,
    delivery: {
      fee: cfg.domicilios.valor,
      minimum: cfg.domicilios.minimo,
      minutes: cfg.domicilios.minutos,
    },
  });
}

async function verConfiguracion(req, res) {
  res.json(vista(await negocio.leerTodo()));
}

async function guardarConfiguracion(req, res) {
  const b = req.body || {};

  const guardar = (clave, valor) =>
    pool.query(
      `insert into negocio (clave, valor) values ($1, $2::jsonb)
     on conflict (clave) do update set valor = $2::jsonb, actualizado_en = now()`,
      [clave, JSON.stringify(valor)],
    );

  const actual = await negocio.leerTodo();

  if (b.info !== undefined) {
    const i = b.info || {};
    const nuevo = { ...actual.info };

    if (i.name !== undefined) {
      nuevo.name = texto(i.name, 60);
      if (nuevo.name.length < 2) return error(res, 400, 'Escribe el nombre del negocio.');
    }

    if (i.city !== undefined) nuevo.city = texto(i.city, 60);
    if (i.address !== undefined) nuevo.address = texto(i.address, 120);

    if (i.location !== undefined) {
      if (i.location === null) {
        nuevo.lat = null;
        nuevo.lng = null;
      } else {
        const lat = Number(i.location?.lat);
        const lng = Number(i.location?.lng);

        // Solo dentro de Colombia, igual que la ubicación de los domicilios.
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

        nuevo.lat = Math.round(lat * 1e6) / 1e6;
        nuevo.lng = Math.round(lng * 1e6) / 1e6;
      }
    }

    if (i.whatsapp !== undefined) {
      const w = texto(i.whatsapp, 30);

      if (w && !celularColombiano(w))
        return error(res, 400, 'Escribe un celular colombiano válido para WhatsApp.');

      nuevo.whatsapp = w ? `57${celularColombiano(w)}` : '';
    }

    await guardar('info', nuevo);
  }

  if (b.taxes !== undefined) {
    const t = b.taxes || {};
    const nuevo = { ...actual.impuestos };

    for (const k of ['incEnabled', 'electronicInvoice']) {
      if (t[k] !== undefined) {
        if (typeof t[k] !== 'boolean') return error(res, 400, `${k} debe ser verdadero o falso.`);
        nuevo[k] = t[k];
      }
    }

    if (t.incRate !== undefined) {
      const r = Number(t.incRate);

      if (!Number.isFinite(r) || r < 0 || r > 30)
        return error(res, 400, 'La tarifa del impuesto debe estar entre 0 y 30 %.');

      nuevo.incRate = r;
    }

    nuevo.tipEnabled = false;
    nuevo.tipRate = 0;
    await guardar('impuestos', nuevo);
  }

  if (b.paymentMethods !== undefined) {
    const m = Array.isArray(b.paymentMethods)
      ? [...new Set(b.paymentMethods.map((x) => String(x).toUpperCase()))]
      : null;

    if (!m || !m.length || m.some((x) => !METODOS_PAGO.includes(x)))
      return error(res, 400, 'Elige al menos un medio de pago válido.');

    await guardar('medios', m);
  }

  if (b.schedule !== undefined) {
    const h = negocio.revisarHorario(b.schedule);
    if (h.fallo) return error(res, 400, h.fallo);
    await guardar('horario', h.horario);
  }

  if (b.orderTypes !== undefined) {
    const o = b.orderTypes || {};

    if (typeof o.recoger !== 'boolean' || typeof o.domicilio !== 'boolean')
      return error(res, 400, 'Los tipos de pedido no son válidos.');

    await guardar('tipos', { recoger: o.recoger, domicilio: o.domicilio });
  }

  if (b.delivery !== undefined) {
    const d = b.delivery || {};
    const valor = Number(d.fee);
    const minimo = Number(d.minimum);
    const minutos = Number(d.minutes);

    if (!Number.isFinite(valor) || valor < 0 || valor > 100000)
      return error(res, 400, 'El valor del domicilio debe estar entre $0 y $100.000.');

    if (!Number.isFinite(minimo) || minimo < 0 || minimo > 1000000)
      return error(res, 400, 'El pedido mínimo no es válido.');

    if (!Number.isInteger(minutos) || minutos < 5 || minutos > 180)
      return error(res, 400, 'El tiempo de entrega debe estar entre 5 y 180 minutos.');

    await guardar('domicilios', { valor: Math.round(valor), minimo: Math.round(minimo), minutos });
  }

  res.json(vista(await negocio.leerTodo()));
}

module.exports = { verNegocio, verConfiguracion, guardarConfiguracion };
