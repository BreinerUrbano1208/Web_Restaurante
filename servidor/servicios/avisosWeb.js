// Notificaciones web (push del navegador), sin Firebase ni la app Android.
// Necesita dos variables en Render: VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY.
// Se generan una sola vez con:  npm run vapid
// Si faltan, las notificaciones web se omiten y el servidor sigue igual.
const webpush = require('web-push');
const pool = require('../config/db');

const PUBLICA = (process.env.VAPID_PUBLIC_KEY || '').trim();
const PRIVADA = (process.env.VAPID_PRIVATE_KEY || '').trim();

const CONTACTO =
  process.env.VAPID_SUBJECT ||
  (process.env.ADMIN_EMAIL
    ? `mailto:${process.env.ADMIN_EMAIL.trim()}`
    : 'mailto:notificaciones@restaurante.local');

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
  console.warn(
    'Aviso: faltan VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY. Las notificaciones web están desactivadas.',
  );
}

async function enviarA(filas, aviso) {
  if (!activo || !filas.length) return;
  const cuerpo = JSON.stringify(aviso);
  const muertas = [];

  await Promise.all(
    filas.map(async (f) => {
      try {
        await webpush.sendNotification(
          { endpoint: f.endpoint, keys: { p256dh: f.p256dh, auth: f.auth } },
          cuerpo,
          { TTL: 3600, urgency: 'high' },
        );
      } catch (e) {
        // 404/410: el navegador ya no existe o quitó el permiso.
        if (e.statusCode === 404 || e.statusCode === 410) muertas.push(f.endpoint);
        else console.error('push web:', e.statusCode || '', e.message);
      }
    }),
  );

  if (muertas.length)
    await pool.query('delete from suscripciones_web where endpoint = any($1::text[])', [muertas]);
}

// Pantalla que abre cada rol al tocar el aviso.
const INICIO = {
  cocina: '/cocina',
  mesero: '/salon',
  cajero: '/pedidos',
  admin: '/pedidos',
  cliente: '/mis-pedidos',
};

/** Avisa a todos los navegadores del personal de esos roles. Nunca lanza error. */
function avisarRoles(roles, { titulo, texto, datos }) {
  if (!activo) return;

  (async () => {
    const { rows } = await pool.query(
      'select * from suscripciones_web where rol = any($1::text[])',
      [roles],
    );

    await Promise.all(
      roles.map((rol) =>
        enviarA(
          rows.filter((r) => r.rol === rol),
          {
            title: titulo,
            body: texto,
            fijo: true,
            url: datos?.tipo === 'llamado' ? '/salon' : INICIO[rol] || '/',
            tag: datos?.pedidoId ? `pedido-${datos.pedidoId}` : datos?.tipo,
          },
        ),
      ),
    );
  })().catch((e) => console.error('push web roles:', e.message));
}

/** Avisa a los navegadores de una cuenta (cliente o personal). Nunca lanza error. */
function avisarUsuario(uid, { titulo, texto, datos }) {
  if (!activo || !uid) return;

  (async () => {
    const { rows } = await pool.query('select * from suscripciones_web where usuario_id = $1', [
      uid,
    ]);
    if (!rows.length) return;

    const url =
      rows[0].rol === 'cliente'
        ? datos?.pedidoId
          ? `/mis-pedidos?pedido=${datos.pedidoId}`
          : '/mis-pedidos'
        : datos?.tipo === 'llamado'
          ? '/salon'
          : INICIO[rows[0].rol] || '/';

    await enviarA(rows, {
      title: titulo,
      body: texto,
      fijo: rows[0].rol !== 'cliente',
      url,
      tag: datos?.pedidoId ? `pedido-${datos.pedidoId}` : datos?.tipo,
    });
  })().catch((e) => console.error('push web usuario:', e.message));
}

module.exports = { PUBLICA, activo, avisarRoles, avisarUsuario };
