// Repartidores.
const pool = require('../config/db');
const { aRepartidor, validar } = require('../modelos/repartidor');
const { error } = require('../utilidades/respuestas');
const { parseId } = require('../utilidades/validaciones');

// Buscador para el campo "Código o nombre": ?q=R-07  o  ?q=carl  (solo repartidores activos).
async function buscarRepartidores(req, res) {
  const q = String(req.query.q || '').trim();
  if (q.length > 60) return error(res, 400, 'Búsqueda muy larga.');
  const patron = `%${q.replace(/[\\%_]/g, '\\$&')}%`;

  const { rows } = await pool.query(
    `select * from repartidores
      where activo and ($1 = '' or codigo ilike $2 or nombre ilike $2)
      order by (upper(codigo) = upper($1)) desc, nombre limit 10`,
    [q, patron],
  );
  res.json(rows.map(aRepartidor));
}

async function listarRepartidores(req, res) {
  const { rows } = await pool.query('select * from repartidores order by activo desc, nombre');
  res.json(rows.map(aRepartidor));
}

async function crearRepartidor(req, res) {
  const { out, fallo } = validar(req.body || {}, { parcial: false });
  if (fallo) return error(res, 400, fallo);

  try {
    const { rows } = await pool.query(
      'insert into repartidores (codigo, nombre, telefono) values ($1, $2, $3) returning *',
      [out.codigo, out.nombre, out.telefono],
    );
    res.status(201).json(aRepartidor(rows[0]));
  } catch (e) {
    if (e.code === '23505') return error(res, 409, 'Ya existe un repartidor con ese código.');
    throw e;
  }
}

async function editarRepartidor(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const { out, fallo } = validar(req.body || {}, { parcial: true });
  if (fallo) return error(res, 400, fallo);
  const campos = Object.keys(out);
  if (!campos.length) return error(res, 400, 'No hay nada que cambiar.');

  try {
    const { rows } = await pool.query(
      `update repartidores set ${campos.map((c, i) => `${c} = $${i + 2}`).join(', ')} where id = $1 returning *`,
      [id, ...campos.map((c) => out[c])],
    );
    if (!rows.length) return error(res, 404, 'Repartidor no encontrado.');
    res.json(aRepartidor(rows[0]));
  } catch (e) {
    if (e.code === '23505') return error(res, 409, 'Ya existe un repartidor con ese código.');
    throw e;
  }
}

// Los pedidos ya despachados conservan su copia de los datos.
async function eliminarRepartidor(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const r = await pool.query('delete from repartidores where id = $1', [id]);
  if (!r.rowCount) return error(res, 404, 'Repartidor no encontrado.');
  res.status(204).end();
}

module.exports = {
  buscarRepartidores,
  listarRepartidores,
  crearRepartidor,
  editarRepartidor,
  eliminarRepartidor,
};
