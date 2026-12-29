// Códigos de 6 dígitos por correo (verificar correo / recuperar contraseña).
const crypto = require('crypto');
const pool = require('../config/db');
const mail = require('./correo');

const VIGENCIA_MIN = 15;
const MAX_INTENTOS = 5;
const ESPERA_REENVIO_S = 60;

const hashCodigo = (uid, proposito, codigo) =>
  crypto
    .createHash('sha256')
    .update(`${uid}:${proposito}:${codigo}:${process.env.JWT_SECRET}`)
    .digest('hex');

// Crea y envía un código. Devuelve 'enviado', 'espera' (pidió otro hace menos de un minuto) o lanza si falla el envío.
async function emitirCodigo(u, proposito) {
  const { rows: previos } = await pool.query(
    `select extract(epoch from now() - creado_en) as seg from codigos_correo
     where usuario_id = $1 and proposito = $2 order by id desc limit 1`,
    [u.id, proposito],
  );
  if (previos.length && Number(previos[0].seg) < ESPERA_REENVIO_S) return 'espera';
  const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');

  await pool.query('delete from codigos_correo where usuario_id = $1 and proposito = $2', [
    u.id,
    proposito,
  ]);

  await pool.query(
    `insert into codigos_correo (usuario_id, proposito, codigo_hash, expira_en)
     values ($1,$2,$3, now() + make_interval(mins => $4))`,
    [u.id, proposito, hashCodigo(u.id, proposito, codigo), VIGENCIA_MIN],
  );

  try {
    await (proposito === 'verificar' ? mail.correoVerificacion : mail.correoRecuperacion)(
      u.correo,
      codigo,
    );
  } catch (e) {
    await pool.query('delete from codigos_correo where usuario_id = $1 and proposito = $2', [
      u.id,
      proposito,
    ]);
    throw e;
  }

  return 'enviado';
}

// true si el código es el vigente. Se gasta al acertar; a los 5 fallos se anula.
async function consumirCodigo(uid, proposito, codigo) {
  const { rows } = await pool.query(
    `select * from codigos_correo where usuario_id = $1 and proposito = $2 and expira_en > now()
     order by id desc limit 1`,
    [uid, proposito],
  );
  if (!rows.length) return false;
  const fila = rows[0];
  if (fila.intentos >= MAX_INTENTOS) return false;
  const esperado = Buffer.from(fila.codigo_hash, 'hex');
  const dado = Buffer.from(hashCodigo(uid, proposito, String(codigo || '').trim()), 'hex');

  if (!crypto.timingSafeEqual(esperado, dado)) {
    await pool.query('update codigos_correo set intentos = intentos + 1 where id = $1', [fila.id]);
    return false;
  }

  await pool.query('delete from codigos_correo where usuario_id = $1 and proposito = $2', [
    uid,
    proposito,
  ]);
  return true;
}

module.exports = { emitirCodigo, consumirCodigo };
