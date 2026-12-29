// Dispositivos que reciben notificaciones push.
const pool = require('../config/db');
const { ROLES } = require('../config/roles');
const push = require('../servicios/avisos');
const { error } = require('../utilidades/respuestas');

// Dispositivos para notificaciones push: la app registra su token al iniciar sesión y lo quita al salir.
async function registrarDispositivo(req, res) {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (token.length < 20 || token.length > 4096) return error(res, 400, 'Token no válido.');

  await pool.query(
    `insert into dispositivos (token, usuario_id, rol) values ($1,$2,$3)
     on conflict (token) do update set usuario_id = $2, rol = $3, actualizado_en = now()`,
    [token, req.uid, req.rol],
  );
  res.json({ ok: true });
}

async function probarDispositivo(req, res) {
  const canal = req.rol === ROLES.CLIENTE ? push.CANAL_CLIENTE : push.CANAL_PERSONAL;
  res.json(await push.probar(req.uid, canal));
}

async function quitarDispositivo(req, res) {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';

  if (token)
    await pool.query('delete from dispositivos where token = $1 and usuario_id = $2', [
      token,
      req.uid,
    ]);

  res.json({ ok: true });
}

module.exports = { registrarDispositivo, probarDispositivo, quitarDispositivo };
