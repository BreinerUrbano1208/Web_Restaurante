// Reservas.
const pool = require('../config/db');
const { aReserva, validarReserva } = require('../modelos/reserva');
const { error } = require('../utilidades/respuestas');
const { parseId } = require('../utilidades/validaciones');

async function listarReservas(req, res) {
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')) ? req.query.date : null;

  const { rows } = fecha
    ? await pool.query(
        "select * from reservas where fecha = $1 and estado <> 'CANCELADA' order by hora",
        [fecha],
      )
    : await pool.query(
        "select * from reservas where fecha >= current_date and estado <> 'CANCELADA' order by fecha, hora limit 200",
      );
  res.json(rows.map(aReserva));
}

async function crearReserva(req, res) {
  const { fallo, out } = validarReserva(req.body || {}, false);
  if (fallo) return error(res, 400, fallo);
  const cols = Object.keys(out);

  const { rows } = await pool.query(
    `insert into reservas (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning *`,
    cols.map((c) => out[c]),
  );
  res.status(201).json(aReserva(rows[0]));
}

async function editarReserva(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const { fallo, out } = validarReserva(req.body || {}, true);
  if (fallo) return error(res, 400, fallo);
  const cols = Object.keys(out);
  if (!cols.length) return error(res, 400, 'No hay nada que cambiar.');

  const { rows } = await pool.query(
    `update reservas set ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} where id = $1 returning *`,
    [id, ...cols.map((c) => out[c])],
  );
  if (!rows.length) return error(res, 404, 'Reserva no encontrada.');
  res.json(aReserva(rows[0]));
}

module.exports = { listarReservas, crearReserva, editarReserva };
