// Productos del menú.
const pool = require('../config/db');
const { validarOpciones } = require('../modelos/opciones');
const { aProducto, validarProducto } = require('../modelos/producto');
const { error } = require('../utilidades/respuestas');
const { normalizarCategoria } = require('../utilidades/validaciones');

async function listarProductos(req, res) {
  const { rows } = await pool.query(
    'select * from productos where disponible = true order by categoria, titulo',
  );
  res.json(rows.map(aProducto));
}

async function listarTodosLosProductos(req, res) {
  const { rows } = await pool.query('select * from productos order by categoria, titulo');
  res.json(rows.map(aProducto));
}

async function verProducto(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) return error(res, 400, 'Id no válido.');
  const { rows } = await pool.query('select * from productos where id = $1', [id]);
  if (!rows.length) return error(res, 404, 'Producto no encontrado.');
  res.json(aProducto(rows[0]));
}

async function crearProducto(req, res) {
  const fallo = validarProducto(req.body);
  if (fallo) return error(res, 400, fallo);
  const b = req.body;
  const op = validarOpciones(b.options);
  if (op.fallo) return error(res, 400, op.fallo);

  const { rows } = await pool.query(
    `insert into productos (titulo, descripcion, categoria, precio, imagen_url, opciones)
     values ($1,$2,$3,$4,$5,$6) returning *`,
    [
      b.title.trim(),
      (b.description || '').trim(),
      normalizarCategoria(b.category),
      Number(b.price),
      b.imageUrl || null,
      op.valor ? JSON.stringify(op.valor) : null,
    ],
  );
  res.status(201).json(aProducto(rows[0]));
}

async function editarProducto(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) return error(res, 400, 'Id no válido.');
  const fallo = validarProducto(req.body);
  if (fallo) return error(res, 400, fallo);
  const b = req.body;
  // Si no llega "options", la personalización que ya tenía se conserva.
  const op = validarOpciones(b.options);
  if (op.fallo) return error(res, 400, op.fallo);

  const { rows } = await pool.query(
    `update productos set titulo=$1, descripcion=$2, categoria=$3, precio=$4, imagen_url=$5,
            opciones = case when $7 then $8::jsonb else opciones end
     where id=$6 returning *`,
    [
      b.title.trim(),
      (b.description || '').trim(),
      normalizarCategoria(b.category),
      Number(b.price),
      b.imageUrl || null,
      id,
      b.options !== undefined,
      op.valor ? JSON.stringify(op.valor) : null,
    ],
  );
  if (!rows.length) return error(res, 404, 'Producto no encontrado.');
  res.json(aProducto(rows[0]));
}

async function cambiarDisponibilidad(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) return error(res, 400, 'Id no válido.');
  if (typeof req.body?.available !== 'boolean') return error(res, 400, 'Falta el campo available.');

  const { rows } = await pool.query('update productos set disponible=$1 where id=$2 returning *', [
    req.body.available,
    id,
  ]);
  if (!rows.length) return error(res, 404, 'Producto no encontrado.');
  res.json(aProducto(rows[0]));
}

// Los pedidos guardan nombre y precio propios, así que borrar un producto no daña el historial.
async function eliminarProducto(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) return error(res, 400, 'Id no válido.');
  const r = await pool.query('delete from productos where id=$1', [id]);
  if (!r.rowCount) return error(res, 404, 'Producto no encontrado.');
  res.status(204).end();
}

module.exports = {
  listarProductos,
  listarTodosLosProductos,
  verProducto,
  crearProducto,
  editarProducto,
  cambiarDisponibilidad,
  eliminarProducto,
};
