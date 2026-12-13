const pool = require('./db');

const POR_DEFECTO = {
  info: { name: 'Mi restaurante', city: '', whatsapp: '', hours: '', closeTime: '' },
  impuestos: { incEnabled: false, incRate: 8, tipEnabled: true, tipRate: 10, electronicInvoice: false },
  medios: ['EFECTIVO', 'TARJETA', 'NEQUI', 'DAVIPLATA', 'BREB'],
  mensajes: {
    ready: 'Hola {nombre}, tu pedido #{n} ya está listo para recoger. ¡Te esperamos!',
    onTheWay: 'Hola {nombre}, tu pedido #{n} va en camino. Llegamos en unos 15 minutos.',
    favor: 'Hola {nombre}, tu pedido #{n} tiene un producto agotado. ¿Lo cambiamos?',
    reservation: 'Hola {nombre}, tu reserva está confirmada para el {fecha} a las {hora}.',
  },
};

async function leerTodo(db = pool) {
  const { rows } = await db.query('select clave, valor from negocio');
  const out = JSON.parse(JSON.stringify(POR_DEFECTO));
  for (const r of rows) {
    out[r.clave] = Array.isArray(out[r.clave]) ? r.valor : { ...out[r.clave], ...r.valor };
  }
  return out;
}

// Impuesto al consumo y propina sugerida sobre un subtotal. La propina es voluntaria y nunca pasa de 10 %.
function totales(subtotal, imp) {
  const sub = Math.round(Number(subtotal) * 100) / 100;
  const inc = imp.incEnabled ? Math.round(sub * Number(imp.incRate)) / 100 : 0;
  const tipRate = imp.tipEnabled ? Math.min(Number(imp.tipRate) || 0, 10) : 0;
  const suggestedTip = Math.round(sub * tipRate) / 100;
  return { subtotal: sub, inc, suggestedTip, tipRate, total: Math.round((sub + inc) * 100) / 100 };
}

const soloDigitos = (t) => String(t || '').replace(/\D/g, '');

module.exports = { leerTodo, totales, POR_DEFECTO, soloDigitos };
