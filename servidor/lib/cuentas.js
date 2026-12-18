const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('./db');
const { celularColombiano, error, asyncH, limitador } = require('./helpers');
const crypto = require('crypto');
const push = require('./push');
const mail = require('./correo');
const { soloCliente, soloAdmin, cualquiera, ROLES } = require('./auth');

const router = express.Router();

const limiteRegistro = limitador(10, 60 * 60 * 1000, 'Demasiados registros. Intenta más tarde.');
const limiteLogin = limitador(15, 10 * 60 * 1000, 'Demasiados intentos. Espera unos minutos.');

const limiteCodigo = limitador(12, 15 * 60 * 1000, 'Demasiados intentos. Espera unos minutos.');

// ---------- Códigos de 6 dígitos por correo (verificar correo / recuperar contraseña) ----------
const VIGENCIA_MIN = 15;
const MAX_INTENTOS = 5;
const ESPERA_REENVIO_S = 60;
const hashCodigo = (uid, proposito, codigo) =>
  crypto.createHash('sha256').update(`${uid}:${proposito}:${codigo}:${process.env.JWT_SECRET}`).digest('hex');

// Crea y envía un código. Devuelve 'enviado', 'espera' (pidió otro hace menos de un minuto) o lanza si falla el envío.
async function emitirCodigo(u, proposito) {
  const { rows: previos } = await pool.query(
    `select extract(epoch from now() - creado_en) as seg from codigos_correo
     where usuario_id = $1 and proposito = $2 order by id desc limit 1`, [u.id, proposito]);
  if (previos.length && Number(previos[0].seg) < ESPERA_REENVIO_S) return 'espera';
  const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await pool.query('delete from codigos_correo where usuario_id = $1 and proposito = $2', [u.id, proposito]);
  await pool.query(
    `insert into codigos_correo (usuario_id, proposito, codigo_hash, expira_en)
     values ($1,$2,$3, now() + make_interval(mins => $4))`,
    [u.id, proposito, hashCodigo(u.id, proposito, codigo), VIGENCIA_MIN]);
  try {
    await (proposito === 'verificar' ? mail.correoVerificacion : mail.correoRecuperacion)(u.correo, codigo);
  } catch (e) {
    await pool.query('delete from codigos_correo where usuario_id = $1 and proposito = $2', [u.id, proposito]);
    throw e;
  }
  return 'enviado';
}

// true si el código es el vigente. Se gasta al acertar; a los 5 fallos se anula.
async function consumirCodigo(uid, proposito, codigo) {
  const { rows } = await pool.query(
    `select * from codigos_correo where usuario_id = $1 and proposito = $2 and expira_en > now()
     order by id desc limit 1`, [uid, proposito]);
  if (!rows.length) return false;
  const fila = rows[0];
  if (fila.intentos >= MAX_INTENTOS) return false;
  const esperado = Buffer.from(fila.codigo_hash, 'hex');
  const dado = Buffer.from(hashCodigo(uid, proposito, String(codigo || '').trim()), 'hex');
  if (!crypto.timingSafeEqual(esperado, dado)) {
    await pool.query('update codigos_correo set intentos = intentos + 1 where id = $1', [fila.id]);
    return false;
  }
  await pool.query('delete from codigos_correo where usuario_id = $1 and proposito = $2', [uid, proposito]);
  return true;
}

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const fechaISO = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d || null);
const aUsuario = (u) => ({
  id: u.id, name: u.nombre, lastName: u.apellidos || null, email: u.correo, phone: u.celular, role: u.rol,
  docType: u.tipo_documento || null, docNumber: u.numero_documento || null,
  birthDate: u.fecha_nacimiento ? new Date(u.fecha_nacimiento.getTime() - u.fecha_nacimiento.getTimezoneOffset() * 60000).toISOString().slice(0, 10) : null,
  address: u.direccion || null, neighborhood: u.barrio || null, city: u.ciudad || null,
  photo: u.foto || null, acceptedData: !!u.acepta_datos,
});
// El rol sale de la base de datos: el correo decide si es cliente, cajero, cocina o administrador.
const firmar = (u) => jwt.sign({ rol: u.rol, uid: u.id }, process.env.JWT_SECRET,
  { expiresIn: u.rol === ROLES.CLIENTE ? '30d' : '12h' });

// Crear cuenta de cliente. Entra directo con sesión iniciada.
router.post('/cuentas/register', limiteRegistro, asyncH(async (req, res) => {
  const b = req.body || {};
  const nombre = typeof b.name === 'string' ? b.name.trim() : '';
  const correo_ = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  const celular = celularColombiano(b.phone);
  const clave = typeof b.password === 'string' ? b.password : '';

  if (nombre.length < 2 || nombre.length > 60) return error(res, 400, 'Escribe tu nombre (entre 2 y 60 letras).');
  if (!CORREO.test(correo_) || correo_.length > 120) return error(res, 400, 'Escribe un correo válido.');
  if (!celular) return error(res, 400, 'Escribe un celular colombiano válido (10 números, empieza por 3).');
  if (clave.length < 8 || clave.length > 72) return error(res, 400, 'La contraseña debe tener entre 8 y 72 caracteres.');
  // Ley 1581 de 2012: sin autorización previa y expresa no se pueden guardar datos personales.
  if (b.acceptData !== true) return error(res, 400, 'Debes aceptar el tratamiento de tus datos personales para crear la cuenta.');

  const hash = await bcrypt.hash(clave, 10);
  const verificar = mail.configurado(); // sin correo configurado en el servidor, la cuenta queda verificada
  let u;
  try {
    const { rows } = await pool.query(
      `insert into usuarios (nombre, correo, celular, password_hash, acepta_datos, acepta_datos_en, correo_verificado)
       values ($1,$2,$3,$4,true,now(),$5) returning *`,
      [nombre, correo_, celular, hash, !verificar]);
    u = rows[0];
  } catch (e) {
    if (e.code === '23505') {
      // Si el correo existe pero nunca se verificó, se reutiliza el registro (el dueño real puede terminar).
      const { rows } = await pool.query('select * from usuarios where lower(correo) = $1', [correo_]);
      if (rows.length && rows[0].rol === ROLES.CLIENTE && !rows[0].correo_verificado && rows[0].activo) {
        const upd = await pool.query(
          `update usuarios set nombre=$2, celular=$3, password_hash=$4, acepta_datos=true, acepta_datos_en=now()
           where id=$1 returning *`, [rows[0].id, nombre, celular, hash]);
        u = upd.rows[0];
      } else {
        return error(res, 409, 'Ya existe una cuenta con ese correo.');
      }
    } else throw e;
  }
  if (!verificar) return res.status(201).json({ token: firmar(u), role: u.rol, user: aUsuario(u) });
  try {
    await emitirCodigo(u, 'verificar');
  } catch (e) {
    console.error('No se pudo enviar el correo de verificación:', e.message);
    await pool.query("delete from usuarios where id = $1 and not correo_verificado", [u.id]);
    return error(res, 502, 'No pudimos enviar el código a ese correo. Revisa que esté bien escrito e inténtalo de nuevo.');
  }
  res.status(202).json({ needsVerification: true, email: u.correo });
}));

router.post('/cuentas/login', limiteLogin, asyncH(async (req, res) => {
  const correo = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const clave = typeof req.body?.password === 'string' ? req.body.password : '';
  const { rows } = await pool.query('select * from usuarios where lower(correo) = $1', [correo]);
  // Mismo mensaje si el correo no existe o la clave está mal (no revela cuáles correos tienen cuenta).
  const ok = rows.length ? await bcrypt.compare(clave, rows[0].password_hash) : false;
  if (!ok) return error(res, 401, 'Correo o contraseña incorrectos.');
  if (!rows[0].activo) return error(res, 403, 'Esta cuenta está desactivada. Habla con el administrador.');
  if (!rows[0].correo_verificado) {
    // Cuenta sin verificar: se manda un código nuevo (si no pidió otro hace menos de un minuto).
    try { await emitirCodigo(rows[0], 'verificar'); } catch (e) { console.error('Reenvío de verificación:', e.message); }
    return res.status(403).json({ error: 'Falta verificar tu correo. Te enviamos un código.', needsVerification: true, email: rows[0].correo });
  }
  res.json({ token: firmar(rows[0]), role: rows[0].rol, user: aUsuario(rows[0]) });
}));

// Verificar el correo con el código de 6 dígitos. Si es correcto, entra con sesión iniciada.
router.post('/cuentas/verificar', limiteCodigo, asyncH(async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const { rows } = await pool.query('select * from usuarios where lower(correo) = $1', [email]);
  const u = rows[0];
  const ok = u && u.activo && await consumirCodigo(u.id, 'verificar', req.body?.code);
  if (!ok) return error(res, 400, 'El código no es correcto o ya venció.');
  const { rows: act } = await pool.query('update usuarios set correo_verificado = true where id = $1 returning *', [u.id]);
  res.json({ token: firmar(act[0]), role: act[0].rol, user: aUsuario(act[0]) });
}));

// Reenviar el código de verificación (respuesta igual exista o no la cuenta).
router.post('/cuentas/reenviar', limiteCodigo, asyncH(async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const { rows } = await pool.query('select * from usuarios where lower(correo) = $1', [email]);
  const u = rows[0];
  if (u && u.activo && !u.correo_verificado) {
    try { await emitirCodigo(u, 'verificar'); } catch (e) { console.error('Reenvío:', e.message); }
  }
  res.json({ ok: true });
}));

// Olvidé mi contraseña: manda un código al correo. Misma respuesta exista o no la cuenta (no revela quién tiene cuenta).
// El administrador no se recupera por aquí: su clave sale de las variables del servidor (ADMIN_PASSWORD).
router.post('/cuentas/olvide', limiteCodigo, asyncH(async (req, res) => {
  if (!mail.configurado()) return error(res, 503, 'La recuperación por correo no está disponible por ahora. Habla con el administrador.');
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const { rows } = await pool.query('select * from usuarios where lower(correo) = $1', [email]);
  const u = rows[0];
  if (u && u.activo && u.rol !== ROLES.ADMIN) {
    try { await emitirCodigo(u, 'recuperar'); } catch (e) { console.error('Recuperación:', e.message); }
  }
  res.json({ ok: true });
}));

router.post('/cuentas/restablecer', limiteCodigo, asyncH(async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const clave = typeof req.body?.password === 'string' ? req.body.password : '';
  if (clave.length < 8 || clave.length > 72) return error(res, 400, 'La contraseña debe tener entre 8 y 72 caracteres.');
  const { rows } = await pool.query('select * from usuarios where lower(correo) = $1', [email]);
  const u = rows[0];
  const ok = u && u.activo && u.rol !== ROLES.ADMIN && await consumirCodigo(u.id, 'recuperar', req.body?.code);
  if (!ok) return error(res, 400, 'El código no es correcto o ya venció.');
  // Haber recibido el código demuestra que el correo es suyo: también queda verificado.
  await pool.query('update usuarios set password_hash = $2, correo_verificado = true where id = $1',
    [u.id, await bcrypt.hash(clave, 10)]);
  res.json({ ok: true });
}));

router.get('/cuentas/me', soloCliente, asyncH(async (req, res) => {
  const { rows } = await pool.query('select * from usuarios where id = $1', [req.uid]);
  if (!rows.length) return error(res, 401, 'Sesión no válida o vencida.');
  res.json(aUsuario(rows[0]));
}));

// Editar mi perfil. La app envía el perfil completo: lo que viene vacío se borra.
const TIPOS_DOC = ['CC', 'CE', 'TI', 'PAS', 'PPT', 'NIT'];
const textoOpcional = (v, max) => {
  if (v === undefined || v === null) return { ok: true, valor: null };
  if (typeof v !== 'string') return { ok: false };
  const t = v.trim();
  if (t.length > max) return { ok: false };
  return { ok: true, valor: t || null };
};

router.patch('/cuentas/me', cualquiera, asyncH(async (req, res) => {
  const b = req.body || {};
  const nombre = typeof b.name === 'string' ? b.name.trim() : '';
  if (nombre.length < 2 || nombre.length > 60) return error(res, 400, 'Escribe tu nombre (entre 2 y 60 letras).');

  const apellidos = textoOpcional(b.lastName, 60);
  if (!apellidos.ok) return error(res, 400, 'Los apellidos son muy largos (máximo 60 letras).');

  let celular = null;
  if (b.phone !== undefined && b.phone !== null && String(b.phone).trim() !== '') {
    celular = celularColombiano(b.phone);
    if (!celular) return error(res, 400, 'Escribe un celular colombiano válido (10 números, empieza por 3).');
  }

  let tipoDoc = null;
  let numDoc = null;
  if (b.docType || b.docNumber) {
    tipoDoc = String(b.docType || '').toUpperCase();
    numDoc = String(b.docNumber || '').trim();
    if (!TIPOS_DOC.includes(tipoDoc)) return error(res, 400, 'Elige el tipo de documento.');
    if (!/^[A-Za-z0-9]{5,15}$/.test(numDoc)) return error(res, 400, 'El número de documento debe tener entre 5 y 15 letras o números, sin puntos ni espacios.');
  }

  let nacimiento = null;
  if (b.birthDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.birthDate) || Number.isNaN(Date.parse(b.birthDate))) {
      return error(res, 400, 'La fecha de nacimiento debe ser válida.');
    }
    const f = new Date(`${b.birthDate}T00:00:00Z`);
    const anios = (Date.now() - f.getTime()) / (365.25 * 24 * 3600 * 1000);
    if (anios < 0 || anios > 120) return error(res, 400, 'La fecha de nacimiento no es válida.');
    nacimiento = b.birthDate;
  }

  const direccion = textoOpcional(b.address, 120);
  const barrio = textoOpcional(b.neighborhood, 80);
  const ciudad = textoOpcional(b.city, 60);
  if (!direccion.ok || !barrio.ok || !ciudad.ok) return error(res, 400, 'Dirección, barrio o ciudad demasiado largos.');

  // Foto: imagen JPEG pequeña en base64 (la app la reduce). null = quitar la foto.
  let foto = null;
  if (b.photo) {
    if (typeof b.photo !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.photo) || b.photo.length > 120000) {
      return error(res, 400, 'La foto no es válida o es muy pesada.');
    }
    foto = b.photo;
  }

  // Aceptar el tratamiento de datos (solo se puede activar, no quitar desde aquí).
  const acepta = b.acceptData === true;

  const { rows } = await pool.query(
    `update usuarios set nombre = $2, apellidos = $3, celular = coalesce($4, celular),
            tipo_documento = $5, numero_documento = $6, fecha_nacimiento = $7,
            direccion = $8, barrio = $9, ciudad = $10, foto = $11,
            acepta_datos = acepta_datos or $12,
            acepta_datos_en = case when not acepta_datos and $12 then now() else acepta_datos_en end
      where id = $1 returning *`,
    [req.uid, nombre, apellidos.valor, celular, tipoDoc, numDoc, nacimiento,
     direccion.valor, barrio.valor, ciudad.valor, foto, acepta]);
  if (!rows.length) return error(res, 401, 'Sesión no válida o vencida.');
  res.json(aUsuario(rows[0]));
}));

// Dispositivos para notificaciones push: la app registra su token al iniciar sesión y lo quita al salir.
router.post('/dispositivos', cualquiera, asyncH(async (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (token.length < 20 || token.length > 4096) return error(res, 400, 'Token no válido.');
  await pool.query(
    `insert into dispositivos (token, usuario_id, rol) values ($1,$2,$3)
     on conflict (token) do update set usuario_id = $2, rol = $3, actualizado_en = now()`,
    [token, req.uid, req.rol]);
  res.json({ ok: true });
}));

router.post('/dispositivos/prueba', cualquiera, asyncH(async (req, res) => {
  const canal = req.rol === ROLES.CLIENTE ? push.CANAL_CLIENTE : push.CANAL_PERSONAL;
  res.json(await push.probar(req.uid, canal));
}));

router.delete('/dispositivos', cualquiera, asyncH(async (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (token) await pool.query('delete from dispositivos where token = $1 and usuario_id = $2', [token, req.uid]);
  res.json({ ok: true });
}));

// ---------- Administrador: personal (cajeros, cocina y otros administradores) ----------
// La lista NO incluye tu propia cuenta: así no puedes desactivarla ni borrarla por error.
router.get('/admin/staff', soloAdmin, asyncH(async (req, res) => {
  const { rows } = await pool.query("select * from usuarios where rol <> 'cliente' and id <> $1 order by id", [req.uid]);
  res.json(rows.map((u) => ({ ...aUsuario(u), active: u.activo })));
}));

router.post('/admin/staff', soloAdmin, asyncH(async (req, res) => {
  const b = req.body || {};
  const nombre = typeof b.name === 'string' ? b.name.trim() : '';
  const correo = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  const clave = typeof b.password === 'string' ? b.password : '';
  const rol = String(b.role || '').toLowerCase();
  if (nombre.length < 2 || nombre.length > 60) return error(res, 400, 'Escribe el nombre (entre 2 y 60 letras).');
  if (!CORREO.test(correo) || correo.length > 120) return error(res, 400, 'Escribe un correo válido.');
  if (clave.length < 8 || clave.length > 72) return error(res, 400, 'La contraseña debe tener entre 8 y 72 caracteres.');
  if (![ROLES.CAJERO, ROLES.COCINA, ROLES.ADMIN, ROLES.MESERO].includes(rol)) return error(res, 400, 'Elige el rol: mesero, cajero, cocina o admin.');
  try {
    const { rows } = await pool.query(
      "insert into usuarios (nombre, correo, celular, password_hash, rol, correo_verificado) values ($1,$2,'',$3,$4,true) returning *",
      [nombre, correo, await bcrypt.hash(clave, 10), rol]);
    res.status(201).json({ ...aUsuario(rows[0]), active: rows[0].activo });
  } catch (e) {
    if (e.code === '23505') return error(res, 409, 'Ya existe una cuenta con ese correo.');
    throw e;
  }
}));

// Activar o desactivar una cuenta del personal (no puedes desactivar la tuya).
router.patch('/admin/staff/:id', soloAdmin, asyncH(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return error(res, 400, 'Id no válido.');
  if (typeof req.body?.active !== 'boolean') return error(res, 400, 'Indica si la cuenta queda activa o no.');
  if (id === req.uid) return error(res, 409, 'No puedes desactivar tu propia cuenta.');
  const { rows } = await pool.query(
    "update usuarios set activo = $2 where id = $1 and rol <> 'cliente' returning *", [id, req.body.active]);
  if (!rows.length) return error(res, 404, 'Cuenta no encontrada.');
  res.json({ ...aUsuario(rows[0]), active: rows[0].activo });
}));

// Editar una cuenta del personal: nombre, contraseña y/o rol. Solo cambia lo que se envía.
// Body: { name?, password?, role? }. Tu propia cuenta no se edita aquí (no aparece en la lista).
router.put('/admin/staff/:id', soloAdmin, asyncH(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return error(res, 400, 'Id no válido.');
  if (id === req.uid) return error(res, 409, 'Tu propia cuenta se edita desde tu perfil.');
  const b = req.body || {};
  const cambios = [];
  const valores = [id];
  if (b.name !== undefined) {
    const nombre = typeof b.name === 'string' ? b.name.trim() : '';
    if (nombre.length < 2 || nombre.length > 60) return error(res, 400, 'Escribe el nombre (entre 2 y 60 letras).');
    valores.push(nombre); cambios.push(`nombre = $${valores.length}`);
  }
  if (b.password !== undefined && b.password !== '') {
    const clave = typeof b.password === 'string' ? b.password : '';
    if (clave.length < 8 || clave.length > 72) return error(res, 400, 'La contraseña debe tener entre 8 y 72 caracteres.');
    valores.push(await bcrypt.hash(clave, 10)); cambios.push(`password_hash = $${valores.length}`);
  }
  if (b.role !== undefined) {
    const rol = String(b.role || '').toLowerCase();
    if (![ROLES.CAJERO, ROLES.COCINA, ROLES.ADMIN, ROLES.MESERO].includes(rol)) return error(res, 400, 'Elige el rol: mesero, cajero, cocina o admin.');
    valores.push(rol); cambios.push(`rol = $${valores.length}`);
  }
  if (!cambios.length) return error(res, 400, 'No hay nada que cambiar.');
  const { rows } = await pool.query(
    `update usuarios set ${cambios.join(', ')} where id = $1 and rol <> 'cliente' returning *`, valores);
  if (!rows.length) return error(res, 404, 'Cuenta no encontrada.');
  res.json({ ...aUsuario(rows[0]), active: rows[0].activo });
}));

// Eliminar una cuenta de cocina o caja. Las de administrador no se borran desde la app (solo se desactivan).
router.delete('/admin/staff/:id', soloAdmin, asyncH(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return error(res, 400, 'Id no válido.');
  if (id === req.uid) return error(res, 409, 'Tu propia cuenta no se puede eliminar.');
  const { rows } = await pool.query('select rol from usuarios where id = $1', [id]);
  if (!rows.length || rows[0].rol === ROLES.CLIENTE) return error(res, 404, 'Cuenta no encontrada.');
  if (rows[0].rol === ROLES.ADMIN) return error(res, 409, 'Las cuentas de administrador no se eliminan desde la app. Desactívala si hace falta.');
  try {
    await pool.query('delete from usuarios where id = $1', [id]);
  } catch (e) {
    // Tiene pedidos o registros asociados: se conserva el historial y la cuenta queda desactivada.
    if (e.code === '23503') {
      await pool.query('update usuarios set activo = false where id = $1', [id]);
      return error(res, 409, 'Esa cuenta tiene pedidos en el historial, por eso no se borra. La dejamos desactivada.');
    }
    throw e;
  }
  res.json({ ok: true });
}));

// Eliminar mi cuenta (derecho de supresión, Ley 1581 de 2012). Se borran los datos personales;
// los pedidos se conservan sin identificar a la persona (soporte contable).
router.delete('/cuentas/me', soloCliente, asyncH(async (req, res) => {
  const clave = typeof req.body?.password === 'string' ? req.body.password : '';
  const { rows } = await pool.query('select * from usuarios where id = $1', [req.uid]);
  if (!rows.length || !(await bcrypt.compare(clave, rows[0].password_hash))) return error(res, 401, 'Contraseña incorrecta.');
  const noDa = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
  const cx = await pool.connect();
  try {
    await cx.query('begin');
    await cx.query('delete from dispositivos where usuario_id = $1', [req.uid]);
    await cx.query('delete from codigos_correo where usuario_id = $1', [req.uid]);
    await cx.query(
      `update usuarios set nombre = 'Cuenta eliminada', apellidos = null, correo = $2, celular = '', password_hash = $3,
         tipo_documento = null, numero_documento = null, fecha_nacimiento = null, direccion = null, barrio = null,
         ciudad = null, foto = null, acepta_datos = false, activo = false, correo_verificado = false, eliminado_en = now()
       where id = $1`, [req.uid, `eliminado-${req.uid}@eliminado.invalid`, noDa]);
    await cx.query('commit');
  } catch (e) { await cx.query('rollback'); throw e; } finally { cx.release(); }
  res.json({ ok: true });
}));

// Al arrancar: la cuenta del administrador sale de ADMIN_EMAIL + ADMIN_PASSWORD (variables de Render).
async function asegurarAdmin() {
  const correo = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const clave = process.env.ADMIN_PASSWORD;
  if (!correo || !clave) {
    console.warn('Aviso: falta ADMIN_EMAIL. El administrador no podrá entrar con correo.');
    return;
  }
  const hash = await bcrypt.hash(clave, 10);
  await pool.query(
    `insert into usuarios (nombre, correo, celular, password_hash, rol, activo, correo_verificado)
     values ('Administrador', $1, '', $2, 'admin', true, true)
     on conflict ((lower(correo))) do update set password_hash = $2, rol = 'admin', activo = true, correo_verificado = true`,
    [correo, hash]);
}

module.exports = router;
module.exports.asegurarAdmin = asegurarAdmin;
