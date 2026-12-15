require('dotenv').config();
const express = require('express');
const cors = require('cors');

// lee variables en render 
const { DATABASE_URL, ADMIN_PASSWORD, JWT_SECRET, PORT = 3000 } = process.env;
if (!DATABASE_URL || !ADMIN_PASSWORD || !JWT_SECRET) {
  console.error('Faltan datos de configuración (DATABASE_URL, ADMIN_PASSWORD, JWT_SECRET).');
  process.exit(1);
}
if (!process.env.STAFF_PASSWORD) {
  console.warn('Aviso: falta STAFF_PASSWORD. Cocina no podrá iniciar sesión hasta que la configures.');
}

const pool = require('./lib/db');
const { error, asyncH, normalizarCategoria, aProducto } = require('./lib/helpers');
const { validarOpciones } = require('./lib/opciones');
const { login, soloAdmin } = require('./lib/auth');

const path = require('path');
const fs = require('fs');
const WEB = process.env.WEB_DIST || path.join(__dirname, '..', 'Codigo', 'web', 'dist');
const hayWeb = fs.existsSync(path.join(WEB, 'index.html'));

const app = express();
// Render pone un proxy delante: sin esto, todos los usuarios parecerían tener la misma IP
// y el bloqueo por intentos fallidos afectaría a todos a la vez.
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '300kb' }));

function validarProducto(b) {
  if (!b || typeof b.title !== 'string' || !b.title.trim()) return 'El nombre es obligatorio.';
  const precio = Number(b.price);
  if (!Number.isFinite(precio) || precio <= 0) return 'El precio debe ser mayor a 0.';
  return null;
}

// Si el servidor también entrega la web, "/" muestra la página; /api/health sirve para revisar que esté vivo.
// version = commit publicado (lo pone Render), para confirmar que un despliegue ya quedó.
app.get('/api/health', (req, res) => res.json({ ok: true, version: (process.env.RENDER_GIT_COMMIT || 'local').slice(0, 7) }));
app.get('/', (req, res, next) => (hayWeb ? next() : res.json({ ok: true })));

// ---------- Login ----------
app.post('/api/auth/login', login);

// ---------- Productos ----------
app.get('/api/products', asyncH(async (req, res) => {
  const { rows } = await pool.query('select * from productos where disponible = true order by categoria, titulo');
  res.json(rows.map(aProducto));
}));

app.get('/api/admin/products', soloAdmin, asyncH(async (req, res) => {
  const { rows } = await pool.query('select * from productos order by categoria, titulo');
  res.json(rows.map(aProducto));
}));

app.get('/api/products/:id', asyncH(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) return error(res, 400, 'Id no válido.');
  const { rows } = await pool.query('select * from productos where id = $1', [id]);
  if (!rows.length) return error(res, 404, 'Producto no encontrado.');
  res.json(aProducto(rows[0]));
}));

app.post('/api/products', soloAdmin, asyncH(async (req, res) => {
  const fallo = validarProducto(req.body);
  if (fallo) return error(res, 400, fallo);
  const b = req.body;
  const op = validarOpciones(b.options);
  if (op.fallo) return error(res, 400, op.fallo);
  const { rows } = await pool.query(
    `insert into productos (titulo, descripcion, categoria, precio, imagen_url, opciones)
     values ($1,$2,$3,$4,$5,$6) returning *`,
    [b.title.trim(), (b.description || '').trim(), normalizarCategoria(b.category), Number(b.price), b.imageUrl || null,
     op.valor ? JSON.stringify(op.valor) : null]
  );
  res.status(201).json(aProducto(rows[0]));
}));

app.put('/api/products/:id', soloAdmin, asyncH(async (req, res) => {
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
    [b.title.trim(), (b.description || '').trim(), normalizarCategoria(b.category), Number(b.price), b.imageUrl || null, id,
     b.options !== undefined, op.valor ? JSON.stringify(op.valor) : null]
  );
  if (!rows.length) return error(res, 404, 'Producto no encontrado.');
  res.json(aProducto(rows[0]));
}));

app.patch('/api/products/:id', soloAdmin, asyncH(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) return error(res, 400, 'Id no válido.');
  if (typeof req.body?.available !== 'boolean') return error(res, 400, 'Falta el campo available.');
  const { rows } = await pool.query('update productos set disponible=$1 where id=$2 returning *', [req.body.available, id]);
  if (!rows.length) return error(res, 404, 'Producto no encontrado.');
  res.json(aProducto(rows[0]));
}));

// Los pedidos guardan nombre y precio propios, así que borrar un producto no daña el historial.
app.delete('/api/products/:id', soloAdmin, asyncH(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) return error(res, 400, 'Id no válido.');
  const r = await pool.query('delete from productos where id=$1', [id]);
  if (!r.rowCount) return error(res, 404, 'Producto no encontrado.');
  res.status(204).end();
}));

// ---------- Pedidos e imágenes ----------
app.use('/api', require('./lib/cuentas'));
app.use('/api', require('./lib/orders'));
app.use('/api', require('./lib/tables'));
app.use('/api', require('./lib/couriers'));
app.use('/api', require('./lib/salon'));
app.use('/api', require('./lib/jornada'));
app.use('/api', require('./lib/uploads'));
app.use('/api', require('./lib/webpush').router);

// ---------- Página web (opcional) ----------
// Si existe la carpeta ../Codigo/web/dist (después de "npm run build" en Codigo/web), el mismo servidor entrega la página.
// Así la web y la API viven en un solo servicio de Render, sin problemas de CORS.
if (hayWeb) {
  app.use(express.static(WEB, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api(\/|$)).*/, (req, res) => res.sendFile(path.join(WEB, 'index.html')));
  console.log(`Sirviendo la página web desde ${WEB}`);
}

// ---------- Errores ----------
app.use((req, res) => error(res, 404, 'Ruta no encontrada.'));
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return error(res, 400, 'JSON no válido.');
  console.error(err);
  error(res, 500, 'Error interno del servidor.');
});

app.listen(PORT, '0.0.0.0', () => console.log(`Servidor listo en el puerto ${PORT}`));

// Crea/actualiza la cuenta del administrador (ADMIN_EMAIL). Si la tabla aún no existe, solo avisa.
require('./lib/cuentas').asegurarAdmin().catch((e) => console.error('No se pudo preparar la cuenta del administrador:', e.message));
