const express = require('express');
const pool = require('./db');
const { celularColombiano, error, asyncH } = require('./helpers');
const { soloAdmin, cajeroAdmin } = require('./auth');

const router = express.Router();

const parseId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const aRepartidor = (r) => ({ id: r.id, code: r.codigo, name: r.nombre, phone: r.telefono, active: r.activo });

function validar(b, { parcial }) {
  const out = {};
  if (!parcial || b.code !== undefined) {
    const codigo = typeof b.code === 'string' ? b.code.trim().toUpperCase() : '';
    if (!/^[A-Z0-9-]{1,10}$/.test(codigo)) return { fallo: 'El código debe tener de 1 a 10 letras, números o guiones (ej. R-07).' };
    out.codigo = codigo;
  }
  if (!parcial || b.name !== undefined) {
    const nombre = typeof b.name === 'string' ? b.name.trim().replace(/\s+/g, ' ') : '';
    if (nombre.length < 2 || nombre.length > 60) return { fallo: 'El nombre debe tener entre 2 y 60 caracteres.' };
    out.nombre = nombre;
  }
  if (!parcial || b.phone !== undefined) {
    const tel = celularColombiano(b.phone);
    if (!tel) return { fallo: 'El teléfono debe ser un celular colombiano de 10 dígitos (ej. 310 456 7890).' };
    out.telefono = tel;
  }
  if (b.active !== undefined) {
    if (typeof b.active !== 'boolean') return { fallo: 'El campo active debe ser verdadero o falso.' };
    out.activo = b.active;
  }
  return { out };
}

// Buscador para el campo "Código o nombre": ?q=R-07  o  ?q=carl  (solo repartidores activos).
router.get('/couriers', cajeroAdmin, asyncH(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length > 60) return error(res, 400, 'Búsqueda muy larga.');
  const patron = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const { rows } = await pool.query(
    `select * from repartidores
      where activo and ($1 = '' or codigo ilike $2 or nombre ilike $2)
      order by (upper(codigo) = upper($1)) desc, nombre limit 10`, [q, patron]);
  res.json(rows.map(aRepartidor));
}));

router.get('/admin/couriers', soloAdmin, asyncH(async (req, res) => {
  const { rows } = await pool.query('select * from repartidores order by activo desc, nombre');
  res.json(rows.map(aRepartidor));
}));

router.post('/admin/couriers', soloAdmin, asyncH(async (req, res) => {
  const { out, fallo } = validar(req.body || {}, { parcial: false });
  if (fallo) return error(res, 400, fallo);
  try {
    const { rows } = await pool.query(
      'insert into repartidores (codigo, nombre, telefono) values ($1, $2, $3) returning *',
      [out.codigo, out.nombre, out.telefono]);
    res.status(201).json(aRepartidor(rows[0]));
  } catch (e) {
    if (e.code === '23505') return error(res, 409, 'Ya existe un repartidor con ese código.');
    throw e;
  }
}));

router.put('/admin/couriers/:id', soloAdmin, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const { out, fallo } = validar(req.body || {}, { parcial: true });
  if (fallo) return error(res, 400, fallo);
  const campos = Object.keys(out);
  if (!campos.length) return error(res, 400, 'No hay nada que cambiar.');
  try {
    const { rows } = await pool.query(
      `update repartidores set ${campos.map((c, i) => `${c} = $${i + 2}`).join(', ')} where id = $1 returning *`,
      [id, ...campos.map((c) => out[c])]);
    if (!rows.length) return error(res, 404, 'Repartidor no encontrado.');
    res.json(aRepartidor(rows[0]));
  } catch (e) {
    if (e.code === '23505') return error(res, 409, 'Ya existe un repartidor con ese código.');
    throw e;
  }
}));

// Los pedidos ya despachados conservan su copia de los datos.
router.delete('/admin/couriers/:id', soloAdmin, asyncH(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const r = await pool.query('delete from repartidores where id = $1', [id]);
  if (!r.rowCount) return error(res, 404, 'Repartidor no encontrado.');
  res.status(204).end();
}));

module.exports = router;
