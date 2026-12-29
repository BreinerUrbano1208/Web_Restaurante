// Notificaciones push con Firebase Cloud Messaging.
// Las credenciales van en la variable FIREBASE_SERVICE_ACCOUNT (el JSON de la cuenta de servicio,
// en texto o en base64). Si no está configurada, las notificaciones se omiten y el servidor sigue igual.
const pool = require('../config/db');
const web = require('./avisosWeb');

let messaging = null;
let intentado = false;

function iniciar() {
  if (intentado) return messaging;
  intentado = true;
  const crudo = process.env.FIREBASE_SERVICE_ACCOUNT;

  if (!crudo) {
    console.warn(
      'Aviso: falta FIREBASE_SERVICE_ACCOUNT. Las notificaciones push están desactivadas.',
    );
    return null;
  }

  try {
    const texto = crudo.trim().startsWith('{')
      ? crudo
      : Buffer.from(crudo, 'base64').toString('utf8');
    const { initializeApp, cert, getApps } = require('firebase-admin/app');
    const { getMessaging } = require('firebase-admin/messaging');
    const cuenta = JSON.parse(texto);

    if (typeof cuenta.private_key === 'string')
      cuenta.private_key = cuenta.private_key.replace(/\\n/g, '\n');

    const app = getApps().length ? getApps()[0] : initializeApp({ credential: cert(cuenta) });
    messaging = getMessaging(app);
    console.log('Notificaciones push activas.');
  } catch (e) {
    console.error('No se pudo iniciar Firebase:', e.message);
  }

  return messaging;
}

// Canales de Android (se crean en la app con su propio sonido).
const CANAL_PERSONAL = 'pedidos_personal';
const CANAL_CLIENTE = 'estado_pedido';

async function enviar(tokens, { titulo, texto, canal, datos }) {
  const m = iniciar();

  if (!m)
    return {
      activo: false,
      enviados: 0,
      fallidos: 0,
      error: 'Firebase no está configurado en el servidor',
    };

  if (!tokens.length)
    return { activo: true, enviados: 0, fallidos: 0, error: 'No hay dispositivos registrados' };

  try {
    const r = await m.sendEachForMulticast({
      tokens,
      notification: { title: titulo, body: texto },
      data: Object.fromEntries(Object.entries(datos || {}).map(([k, v]) => [k, String(v)])),
      android: { priority: 'high', notification: { channelId: canal, sound: 'default' } },
    });
    // Borra los tokens que ya no sirven (app desinstalada, etc.).
    const muertos = [];

    r.responses.forEach((x, i) => {
      const c = x.error?.code;

      if (
        c === 'messaging/registration-token-not-registered' ||
        c === 'messaging/invalid-registration-token'
      ) {
        muertos.push(tokens[i]);
      }
    });

    if (muertos.length)
      await pool.query('delete from dispositivos where token = any($1::text[])', [muertos]);

    const primerError = r.responses.find((x) => x.error)?.error;
    console.log(`push: ${r.successCount} enviados, ${r.failureCount} fallidos de ${tokens.length}`);
    if (primerError) console.error('push error:', primerError.code, primerError.message);

    return {
      activo: true,
      enviados: r.successCount,
      fallidos: r.failureCount,
      error: primerError ? `${primerError.code}` : null,
    };
  } catch (e) {
    console.error('Error enviando push:', e.message);
    return { activo: true, enviados: 0, fallidos: tokens.length, error: e.message };
  }
}

// Prueba: manda una notificación a los dispositivos de una cuenta y cuenta qué pasó.
async function probar(uid, canal) {
  const { rows } = await pool.query('select token from dispositivos where usuario_id = $1', [uid]);

  const r = await enviar(
    rows.map((x) => x.token),
    {
      titulo: 'Notificación de prueba',
      texto: 'Si ves y escuchas esto, las notificaciones funcionan.',
      canal,
      datos: { tipo: 'prueba' },
    },
  );
  return { dispositivos: rows.length, ...r };
}

// Todas las funciones son "dispara y olvida": nunca rompen la respuesta del pedido.
function avisarRoles(roles, contenido) {
  web.avisarRoles(roles, contenido);
  if (!iniciar()) return;

  (async () => {
    const { rows } = await pool.query(
      'select token from dispositivos where rol = any($1::text[])',
      [roles],
    );
    console.log(`push a ${roles.join('/')}: ${rows.length} dispositivos`);

    await enviar(
      rows.map((r) => r.token),
      { ...contenido, canal: CANAL_PERSONAL },
    );
  })().catch((e) => console.error('push roles:', e.message));
}

function avisarUsuario(uid, contenido) {
  if (!uid) return;
  web.avisarUsuario(uid, contenido);
  if (!iniciar()) return;

  (async () => {
    const { rows } = await pool.query('select token from dispositivos where usuario_id = $1', [
      uid,
    ]);
    console.log(`push a cliente ${uid}: ${rows.length} dispositivos`);

    await enviar(
      rows.map((r) => r.token),
      { ...contenido, canal: CANAL_CLIENTE },
    );
  })().catch((e) => console.error('push usuario:', e.message));
}

const TEXTO_ESTADO = {
  RECIBIDO: ['Pedido recibido', 'Recibimos tu pedido. Pronto empezamos a prepararlo.'],
  EN_PREPARACION: ['Estamos preparando tu pedido', 'Tu pedido ya está en la cocina.'],
  LISTO: ['¡Tu pedido está listo!', 'Ya puedes recogerlo o va en camino.'],
  EN_CAMINO: ['Tu domicilio ya salió', 'Tu pedido va en camino.'],
  ENTREGADO: ['Pedido entregado', '¡Gracias por tu compra! Que lo disfrutes.'],
  CANCELADO: ['Pedido cancelado', 'Tu pedido fue cancelado.'],
};

function avisarEstadoCliente(uid, pedidoId, estado) {
  const t = TEXTO_ESTADO[estado];
  if (!t) return;
  avisarUsuario(uid, { titulo: t[0], texto: t[1], datos: { tipo: 'estado', pedidoId, estado } });
}

module.exports = {
  probar,
  CANAL_PERSONAL,
  CANAL_CLIENTE,
  avisarRoles,
  avisarUsuario,
  avisarEstadoCliente,
};
