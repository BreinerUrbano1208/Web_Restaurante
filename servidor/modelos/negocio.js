const pool = require('../config/db');

const TZ = process.env.TZ_LOCAL || 'America/Bogota';

// Horario de una semana: 0 = domingo … 6 = sábado. Horas en formato 24 h ("16:00").
const DIA_TIPICO = { activo: true, abre: '16:00', cierra: '22:00' };

const POR_DEFECTO = {
  // lat/lng: punto del local marcado en el mapa (null si no se ha marcado).
  info: {
    name: 'Mi restaurante',
    city: '',
    whatsapp: '',
    address: '',
    lat: null,
    lng: null,
    hours: '',
    closeTime: '',
  },
  // En el local no se cobra propina: tipEnabled queda siempre apagado.
  impuestos: {
    incEnabled: false,
    incRate: 8,
    tipEnabled: false,
    tipRate: 0,
    electronicInvoice: false,
  },
  medios: ['EFECTIVO', 'TARJETA', 'NEQUI', 'DAVIPLATA', 'BREB'],
  // usar = false: la tienda en línea recibe pedidos mientras la jornada esté abierta, sin mirar la hora.
  horario: { usar: false, dias: Array.from({ length: 7 }, () => ({ ...DIA_TIPICO })) },
  // Qué pueden pedir los clientes desde la web (en el local siempre se pueden tomar los tres).
  tipos: { recoger: true, domicilio: true },
  // valor: domicilio sugerido al despachar (no suma a ventas); minimo: pedido mínimo en la web; minutos: tiempo de entrega aproximado.
  domicilios: { valor: 0, minimo: 0, minutos: 30 },
};

async function leerTodo(db = pool) {
  const { rows } = await db.query('select clave, valor from negocio');
  const out = JSON.parse(JSON.stringify(POR_DEFECTO));

  for (const r of rows) {
    if (!(r.clave in out)) continue; // claves viejas que ya no se usan (por ejemplo, los mensajes)
    out[r.clave] = Array.isArray(out[r.clave]) ? r.valor : { ...out[r.clave], ...r.valor };
  }

  out.impuestos.tipEnabled = false;
  out.impuestos.tipRate = 0;
  return out;
}

// Impuesto al consumo sobre un subtotal. La propina ya no se cobra.
function totales(subtotal, imp) {
  const sub = Math.round(Number(subtotal) * 100) / 100;
  const inc = imp.incEnabled ? Math.round(sub * Number(imp.incRate)) / 100 : 0;

  return {
    subtotal: sub,
    inc,
    suggestedTip: 0,
    tipRate: 0,
    total: Math.round((sub + inc) * 100) / 100,
  };
}

// ---------- Horario ----------
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

const aMinutos = (h) => {
  const [a, b] = h.split(':').map(Number);
  return a * 60 + b;
};

/** Día de la semana (0 = domingo) y minuto del día en la hora de Colombia. */
function ahoraLocal(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TZ,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );

  return {
    dia: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday),
    min: Number(p.hour) * 60 + Number(p.minute),
  };
}

/** ¿La tienda en línea está dentro del horario? Un turno puede pasar la medianoche (abre 18:00, cierra 02:00). */
function dentroDeHorario(horario, d = new Date()) {
  if (!horario?.usar) return true;
  const { dia, min } = ahoraLocal(d);
  const hoy = horario.dias?.[dia];
  const ayer = horario.dias?.[(dia + 6) % 7];

  if (ayer?.activo && aMinutos(ayer.cierra) <= aMinutos(ayer.abre) && min < aMinutos(ayer.cierra))
    return true;

  if (!hoy?.activo) return false;
  const a = aMinutos(hoy.abre);
  const c = aMinutos(hoy.cierra);
  return c > a ? min >= a && min < c : min >= a;
}

/** "16:00" -> "4:00 p. m."; "12:00" -> "12:00 m." */
function hora12(h) {
  const [a, b] = h.split(':').map(Number);
  if (a === 12 && b === 0) return '12:00 m.';
  return `${a % 12 || 12}:${String(b).padStart(2, '0')} ${a < 12 ? 'a. m.' : 'p. m.'}`;
}

/** Texto corto para la barra de arriba y la tienda: "Hoy de 4:00 p. m. a 10:00 p. m." */
function textoHorario(cfg, d = new Date()) {
  if (!cfg.horario?.usar) return cfg.info.hours || '';
  const hoy = cfg.horario.dias?.[ahoraLocal(d).dia];
  if (!hoy?.activo) return 'Hoy cerrado';
  return `Hoy de ${hora12(hoy.abre)} a ${hora12(hoy.cierra)}`;
}

/** Revisa el horario que manda el administrador. Devuelve el horario limpio o un texto con el error. */
function revisarHorario(h) {
  if (
    !h ||
    typeof h !== 'object' ||
    typeof h.usar !== 'boolean' ||
    !Array.isArray(h.dias) ||
    h.dias.length !== 7
  ) {
    return { fallo: 'El horario no es válido.' };
  }

  const NOMBRES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const dias = [];

  for (let i = 0; i < 7; i++) {
    const x = h.dias[i] || {};

    if (
      typeof x.activo !== 'boolean' ||
      !HORA.test(String(x.abre)) ||
      !HORA.test(String(x.cierra))
    ) {
      return { fallo: `Revisa las horas del ${NOMBRES[i]}.` };
    }

    if (x.activo && x.abre === x.cierra)
      return { fallo: `El ${NOMBRES[i]} abre y cierra a la misma hora.` };

    dias.push({ activo: x.activo, abre: x.abre, cierra: x.cierra });
  }

  return { horario: { usar: h.usar, dias } };
}

const soloDigitos = (t) => String(t || '').replace(/\D/g, '');

module.exports = {
  leerTodo,
  totales,
  POR_DEFECTO,
  soloDigitos,
  dentroDeHorario,
  textoHorario,
  revisarHorario,
  hora12,
};
