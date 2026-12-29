// Modelo de reserva.
const { texto, celularColombiano } = require('../utilidades/validaciones');

const soloFecha = (f) => {
  if (f instanceof Date) {
    const p = (n) => String(n).padStart(2, '0');
    return `${f.getFullYear()}-${p(f.getMonth() + 1)}-${p(f.getDate())}`;
  }

  return String(f).slice(0, 10);
};

const aReserva = (r) => ({
  id: r.id,
  name: r.nombre,
  phone: r.celular,
  people: r.personas,
  date: soloFecha(r.fecha),
  time: String(r.hora).slice(0, 5),
  tables: r.mesas,
  status: r.estado,
  note: r.nota,
});

function validarReserva(b, parcial) {
  const out = {};

  if (!parcial || b.name !== undefined) {
    const n = texto(b.name, 60);
    if (n.length < 2) return { fallo: 'Escribe el nombre de la reserva.' };
    out.nombre = n;
  }

  if (b.phone !== undefined) {
    const p = texto(b.phone, 30);
    if (p && !celularColombiano(p)) return { fallo: 'Celular colombiano no válido.' };
    out.celular = p ? celularColombiano(p) : '';
  }

  if (!parcial || b.people !== undefined) {
    const n = Number(b.people);
    if (!Number.isInteger(n) || n < 1 || n > 100) return { fallo: 'Personas: entre 1 y 100.' };
    out.personas = n;
  }

  if (!parcial || b.date !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date)))
      return { fallo: 'Fecha no válida (AAAA-MM-DD).' };

    out.fecha = b.date;
  }

  if (!parcial || b.time !== undefined) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.time)))
      return { fallo: 'Hora no válida (HH:MM).' };

    out.hora = b.time;
  }

  if (b.tables !== undefined) {
    if (!Array.isArray(b.tables) || b.tables.some((x) => !Number.isInteger(x) || x < 1 || x > 200))
      return { fallo: 'Mesas no válidas.' };

    out.mesas = b.tables;
  }

  if (b.status !== undefined) {
    if (!['SIN_CONFIRMAR', 'CONFIRMADA', 'CANCELADA'].includes(b.status))
      return { fallo: 'Estado no válido.' };

    out.estado = b.status;
  }

  if (b.note !== undefined) out.nota = texto(b.note, 200) || null;
  return { out };
}

module.exports = { aReserva, validarReserva };
