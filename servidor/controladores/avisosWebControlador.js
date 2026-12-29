// Suscripción de los navegadores a las notificaciones.
const pool = require('../config/db');
const { activo, PUBLICA } = require('../servicios/avisosWeb');
const { error } = require('../utilidades/respuestas');

// Llave pública para que el navegador se suscriba (null = notificaciones apagadas en el servidor).
function verLlavePublica(req, res) {
  res.json({ key: activo ? PUBLICA : null });
}

// El navegador de esta cuenta quiere recibir avisos.
async function suscribir(req, res) {
  if (!activo) return error(res, 503, 'Las notificaciones no están configuradas en el servidor.');
  const s = req.body || {};
  const endpoint = typeof s.endpoint === 'string' ? s.endpoint : '';
  const p256dh = typeof s.keys?.p256dh === 'string' ? s.keys.p256dh : '';
  const auth = typeof s.keys?.auth === 'string' ? s.keys.auth : '';

  if (
    !/^https:\/\//.test(endpoint) ||
    endpoint.length > 1000 ||
    !p256dh ||
    p256dh.length > 200 ||
    !auth ||
    auth.length > 100
  ) {
    return error(res, 400, 'La suscripción no es válida.');
  }

  if (!req.uid) return error(res, 400, 'Entra con tu cuenta para activar las notificaciones.');

  // Si el mismo navegador ya estaba con otra cuenta, pasa a esta.
  await pool.query(
    `insert into suscripciones_web (endpoint, p256dh, auth, usuario_id, rol) values ($1, $2, $3, $4, $5)
     on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth,
       usuario_id = excluded.usuario_id, rol = excluded.rol, creado_en = now()`,
    [endpoint, p256dh, auth, req.uid, req.rol],
  );
  res.status(201).json({ ok: true });
}

// Al cerrar sesión o apagar los avisos.
async function quitarSuscripcion(req, res) {
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';

  if (endpoint)
    await pool.query('delete from suscripciones_web where endpoint = $1 and usuario_id = $2', [
      endpoint,
      req.uid || 0,
    ]);

  res.status(204).end();
}

module.exports = { verLlavePublica, suscribir, quitarSuscripcion };
