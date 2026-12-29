// Cuentas del personal (cajeros, cocina, meseros y administradores).
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { ROLES } = require('../config/roles');
const { aUsuario, CORREO } = require('../modelos/usuario');
const { error } = require('../utilidades/respuestas');

// La lista NO incluye tu propia cuenta: así no puedes desactivarla ni borrarla por error.
async function listarPersonal(req, res) {
  const { rows } = await pool.query(
    "select * from usuarios where rol <> 'cliente' and id <> $1 order by id",
    [req.uid],
  );
  res.json(rows.map((u) => ({ ...aUsuario(u), active: u.activo })));
}

async function crearPersonal(req, res) {
  const b = req.body || {};
  const nombre = typeof b.name === 'string' ? b.name.trim() : '';
  const correo = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  const clave = typeof b.password === 'string' ? b.password : '';
  const rol = String(b.role || '').toLowerCase();

  if (nombre.length < 2 || nombre.length > 60)
    return error(res, 400, 'Escribe el nombre (entre 2 y 60 letras).');

  if (!CORREO.test(correo) || correo.length > 120)
    return error(res, 400, 'Escribe un correo válido.');

  if (clave.length < 8 || clave.length > 72)
    return error(res, 400, 'La contraseña debe tener entre 8 y 72 caracteres.');

  if (![ROLES.CAJERO, ROLES.COCINA, ROLES.ADMIN, ROLES.MESERO].includes(rol))
    return error(res, 400, 'Elige el rol: mesero, cajero, cocina o admin.');

  try {
    const { rows } = await pool.query(
      "insert into usuarios (nombre, correo, celular, password_hash, rol, correo_verificado) values ($1,$2,'',$3,$4,true) returning *",
      [nombre, correo, await bcrypt.hash(clave, 10), rol],
    );
    res.status(201).json({ ...aUsuario(rows[0]), active: rows[0].activo });
  } catch (e) {
    if (e.code === '23505') return error(res, 409, 'Ya existe una cuenta con ese correo.');
    throw e;
  }
}

// Activar o desactivar una cuenta del personal (no puedes desactivar la tuya).
async function activarPersonal(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return error(res, 400, 'Id no válido.');

  if (typeof req.body?.active !== 'boolean')
    return error(res, 400, 'Indica si la cuenta queda activa o no.');

  if (id === req.uid) return error(res, 409, 'No puedes desactivar tu propia cuenta.');

  const { rows } = await pool.query(
    "update usuarios set activo = $2 where id = $1 and rol <> 'cliente' returning *",
    [id, req.body.active],
  );
  if (!rows.length) return error(res, 404, 'Cuenta no encontrada.');
  res.json({ ...aUsuario(rows[0]), active: rows[0].activo });
}

// Editar una cuenta del personal: nombre, contraseña y/o rol. Solo cambia lo que se envía.
// Body: { name?, password?, role? }. Tu propia cuenta no se edita aquí (no aparece en la lista).
async function editarPersonal(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return error(res, 400, 'Id no válido.');
  if (id === req.uid) return error(res, 409, 'Tu propia cuenta se edita desde tu perfil.');
  const b = req.body || {};
  const cambios = [];
  const valores = [id];

  if (b.name !== undefined) {
    const nombre = typeof b.name === 'string' ? b.name.trim() : '';

    if (nombre.length < 2 || nombre.length > 60)
      return error(res, 400, 'Escribe el nombre (entre 2 y 60 letras).');

    valores.push(nombre);
    cambios.push(`nombre = $${valores.length}`);
  }

  if (b.password !== undefined && b.password !== '') {
    const clave = typeof b.password === 'string' ? b.password : '';

    if (clave.length < 8 || clave.length > 72)
      return error(res, 400, 'La contraseña debe tener entre 8 y 72 caracteres.');

    valores.push(await bcrypt.hash(clave, 10));
    cambios.push(`password_hash = $${valores.length}`);
  }

  if (b.role !== undefined) {
    const rol = String(b.role || '').toLowerCase();

    if (![ROLES.CAJERO, ROLES.COCINA, ROLES.ADMIN, ROLES.MESERO].includes(rol))
      return error(res, 400, 'Elige el rol: mesero, cajero, cocina o admin.');

    valores.push(rol);
    cambios.push(`rol = $${valores.length}`);
  }

  if (!cambios.length) return error(res, 400, 'No hay nada que cambiar.');

  const { rows } = await pool.query(
    `update usuarios set ${cambios.join(', ')} where id = $1 and rol <> 'cliente' returning *`,
    valores,
  );
  if (!rows.length) return error(res, 404, 'Cuenta no encontrada.');
  res.json({ ...aUsuario(rows[0]), active: rows[0].activo });
}

// Eliminar una cuenta de cocina o caja. Las de administrador no se borran desde la app (solo se desactivan).
async function eliminarPersonal(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return error(res, 400, 'Id no válido.');
  if (id === req.uid) return error(res, 409, 'Tu propia cuenta no se puede eliminar.');
  const { rows } = await pool.query('select rol from usuarios where id = $1', [id]);

  if (!rows.length || rows[0].rol === ROLES.CLIENTE)
    return error(res, 404, 'Cuenta no encontrada.');

  if (rows[0].rol === ROLES.ADMIN)
    return error(
      res,
      409,
      'Las cuentas de administrador no se eliminan desde la app. Desactívala si hace falta.',
    );

  try {
    await pool.query('delete from usuarios where id = $1', [id]);
  } catch (e) {
    // Tiene pedidos o registros asociados: se conserva el historial y la cuenta queda desactivada.
    if (e.code === '23503') {
      await pool.query('update usuarios set activo = false where id = $1', [id]);

      return error(
        res,
        409,
        'Esa cuenta tiene pedidos en el historial, por eso no se borra. La dejamos desactivada.',
      );
    }

    throw e;
  }

  res.json({ ok: true });
}

module.exports = {
  listarPersonal,
  crearPersonal,
  activarPersonal,
  editarPersonal,
  eliminarPersonal,
};
