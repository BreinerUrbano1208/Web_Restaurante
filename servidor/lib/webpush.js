// Notificaciones web (push del navegador), sin Firebase ni la app Android.
// Necesita dos variables en Render: VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY.
// Se generan una sola vez con:  npm run vapid
// Si faltan, las notificaciones web se omiten y el servidor sigue igual.
const express = require('express');
const webpush = require('web-push');
const pool = require('./db');
const { error, asyncH } = require('./helpers');
const { cualquiera } = require('./auth');

const PUBLICA = (process.env.VAPID_PUBLIC_KEY || '').trim();
const PRIVADA = (process.env.VAPID_PRIVATE_KEY || '').trim();
const CONTACTO = process.env.VAPID_SUBJECT
  || (process.env.ADMIN_EMAIL ? `mailto:${process.env.ADMIN_EMAIL.trim()}` : 'mailto:notificaciones@restaurante.local');

let activo = false;
if (PUBLICA && PRIVADA) {
  try {
    webpush.setVapidDetails(CONTACTO, PUBLICA, PRIVADA);
    activo = true;
    console.log('Notificaciones web activas.');
  } catch (e) {
    console.error('Las llaves VAPID no son válidas:', e.message);
  }
} else {
  console.warn('Aviso: faltan VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY. Las notificaciones web están desactivadas.');
}

const router = express.Router();

// Llave pública para que el navegador se suscriba (null = notificaciones apagadas en el servidor).
router.get('/push/key', (req, res) => res.json({ key: activo ? PUBLICA : null }));

// El navegador de esta cuenta quiere recibir avisos.
router.post('/push/subscribe', cualquiera, asyncH(async (req, res) => {
  if (!activo) return error(res, 503, 'Las notificaciones no están configuradas en el servidor.');
  const s = req.body || {};
  const endpoint = typeof s.endpoint === 'string' ? s.endpoint : '';
  const p256dh = typeof s.keys?.p256dh === 'string' ? s.keys.p256dh : '';
  const auth = typeof s.keys?.auth === 'string' ? s.keys.auth : '';
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || p256dh.length > 200 || !auth || auth.length > 100) {
    return error(res, 400, 'La suscripción no es válida.');
  }
  if (!req.uid) return error(res, 400, 'Entra con tu cuenta para activar las notificaciones.');
  // Si el mismo navegador ya estaba con otra cuenta, pasa a esta.
  await pool.query(
    `insert into suscripciones_web (endpoint, p256dh, auth, usuario_id, rol) values ($1, $2, $3, $4, $5)
     on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth,
       usuario_id = excluded.usuario_id, rol = excluded.rol, creado_en = now()`,
    [endpoint, p256dh, auth, req.uid, req.rol]);
  res.status(201).json({ ok: true });
}));

// Al cerrar sesión o apagar los avisos.
router.post('/push/unsubscribe', cualquiera, asyncH(async (req, res) => {
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
  if (endpoint) await pool.query('delete from suscripciones_web where endpoint = $1 and usuario_id = $2', [endpoint, req.uid || 0]);
  res.status(204).end();
}));

async function enviarA(filas, aviso) {
  if (!activo || !filas.length) return;
  const cuerpo = JSON.stringify(aviso);
  const muertas = [];
  await Promise.all(filas.map(async (f) => {
    try {
      await webpush.sendNotification({ endpoint: f.endpoint, keys: { p256dh: f.p256dh, auth: f.auth } }, cuerpo, { TTL: 3600, urgency: 'high' });
    } catch (e) {
      // 404/410: el navegador ya no existe o quitó el permiso.
      if (e.statusCode === 404 || e.statusCode === 410) muertas.push(f.endpoint);
      else console.error('push web:', e.statusCode || '', e.message);
    }
  }));
  if (muertas.length) await pool.query('delete from suscripciones_web where endpoint = any($1::text[])', [muertas]);
}

// Pantalla que abre cada rol al tocar el aviso.
const INICIO = { cocina: '/cocina', mesero: '/salon', cajero: '/pedidos', admin: '/pedidos', cliente: '/mis-pedidos' };

/** Avisa a todos los navegadores del personal de esos roles. Nunca lanza error. */
function avisarRoles(roles, { titulo, texto, datos }) {
  if (!activo) return;
  (async () => {
    const { rows } = await pool.query('select * from suscripciones_web where rol = any($1::text[])', [roles]);
    await Promise.all(roles.map((rol) => enviarA(rows.filter((r) => r.rol === rol),
      { title: titulo, body: texto, fijo: true, url: datos?.tipo === 'llamado' ? '/salon' : INICIO[rol] || '/', tag: datos?.pedidoId ? `pedido-${datos.pedidoId}` : datos?.tipo })));
  })().catch((e) => console.error('push web roles:', e.message));
}

/** Avisa a los navegadores de una cuenta (cliente o personal). Nunca lanza error. */
function avisarUsuario(uid, { titulo, texto, datos }) {
  if (!activo || !uid) return;
  (async () => {
    const { rows } = await pool.query('select * from suscripciones_web where usuario_id = $1', [uid]);
    if (!rows.length) return;
    const url = rows[0].rol === 'cliente'
      ? (datos?.pedidoId ? `/mis-pedidos?pedido=${datos.pedidoId}` : '/mis-pedidos')
      : datos?.tipo === 'llamado' ? '/salon' : INICIO[rows[0].rol] || '/';
    await enviarA(rows, { title: titulo, body: texto, fijo: rows[0].rol !== 'cliente', url, tag: datos?.pedidoId ? `pedido-${datos.pedidoId}` : datos?.tipo });
  })().catch((e) => console.error('push web usuario:', e.message));
}

module.exports = { router, avisarRoles, avisarUsuario };
