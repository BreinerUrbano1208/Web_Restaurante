// Cuentas: registro, inicio de sesión, contraseña y perfil.
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const pool = require('../config/db');
const { ROLES } = require('../config/roles');
const { CORREO, firmar, aUsuario } = require('../modelos/usuario');
const { emitirCodigo, consumirCodigo } = require('../servicios/codigosCorreo');
const mail = require('../servicios/correo');
const { error } = require('../utilidades/respuestas');
const { celularColombiano } = require('../utilidades/validaciones');

// Crear cuenta de cliente. Entra directo con sesión iniciada.
async function registrar(req, res) {
  const b = req.body || {};
  const nombre = typeof b.name === 'string' ? b.name.trim() : '';
  const correo_ = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  const celular = celularColombiano(b.phone);
  const clave = typeof b.password === 'string' ? b.password : '';

  if (nombre.length < 2 || nombre.length > 60)
    return error(res, 400, 'Escribe tu nombre (entre 2 y 60 letras).');

  if (!CORREO.test(correo_) || correo_.length > 120)
    return error(res, 400, 'Escribe un correo válido.');

  if (!celular)
    return error(res, 400, 'Escribe un celular colombiano válido (10 números, empieza por 3).');

  if (clave.length < 8 || clave.length > 72)
    return error(res, 400, 'La contraseña debe tener entre 8 y 72 caracteres.');

  // Ley 1581 de 2012: sin autorización previa y expresa no se pueden guardar datos personales.
  if (b.acceptData !== true)
    return error(
      res,
      400,
      'Debes aceptar el tratamiento de tus datos personales para crear la cuenta.',
    );

  const hash = await bcrypt.hash(clave, 10);
  const verificar = mail.configurado(); // sin correo configurado en el servidor, la cuenta queda verificada
  let u;

  try {
    const { rows } = await pool.query(
      `insert into usuarios (nombre, correo, celular, password_hash, acepta_datos, acepta_datos_en, correo_verificado)
       values ($1,$2,$3,$4,true,now(),$5) returning *`,
      [nombre, correo_, celular, hash, !verificar],
    );
    u = rows[0];
  } catch (e) {
    if (e.code === '23505') {
      // Si el correo existe pero nunca se verificó, se reutiliza el registro (el dueño real puede terminar).
      const { rows } = await pool.query('select * from usuarios where lower(correo) = $1', [
        correo_,
      ]);

      if (
        rows.length &&
        rows[0].rol === ROLES.CLIENTE &&
        !rows[0].correo_verificado &&
        rows[0].activo
      ) {
        const upd = await pool.query(
          `update usuarios set nombre=$2, celular=$3, password_hash=$4, acepta_datos=true, acepta_datos_en=now()
           where id=$1 returning *`,
          [rows[0].id, nombre, celular, hash],
        );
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
    await pool.query('delete from usuarios where id = $1 and not correo_verificado', [u.id]);

    return error(
      res,
      502,
      'No pudimos enviar el código a ese correo. Revisa que esté bien escrito e inténtalo de nuevo.',
    );
  }

  res.status(202).json({ needsVerification: true, email: u.correo });
}

async function iniciarSesion(req, res) {
  const correo = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const clave = typeof req.body?.password === 'string' ? req.body.password : '';
  const { rows } = await pool.query('select * from usuarios where lower(correo) = $1', [correo]);
  // Mismo mensaje si el correo no existe o la clave está mal (no revela cuáles correos tienen cuenta).
  const ok = rows.length ? await bcrypt.compare(clave, rows[0].password_hash) : false;
  if (!ok) return error(res, 401, 'Correo o contraseña incorrectos.');

  if (!rows[0].activo)
    return error(res, 403, 'Esta cuenta está desactivada. Habla con el administrador.');

  if (!rows[0].correo_verificado) {
    // Cuenta sin verificar: se manda un código nuevo (si no pidió otro hace menos de un minuto).
    try {
      await emitirCodigo(rows[0], 'verificar');
    } catch (e) {
      console.error('Reenvío de verificación:', e.message);
    }

    return res.status(403).json({
      error: 'Falta verificar tu correo. Te enviamos un código.',
      needsVerification: true,
      email: rows[0].correo,
    });
  }

  res.json({ token: firmar(rows[0]), role: rows[0].rol, user: aUsuario(rows[0]) });
}

// Verificar el correo con el código de 6 dígitos. Si es correcto, entra con sesión iniciada.
async function verificarCorreo(req, res) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const { rows } = await pool.query('select * from usuarios where lower(correo) = $1', [email]);
  const u = rows[0];
  const ok = u && u.activo && (await consumirCodigo(u.id, 'verificar', req.body?.code));
  if (!ok) return error(res, 400, 'El código no es correcto o ya venció.');

  const { rows: act } = await pool.query(
    'update usuarios set correo_verificado = true where id = $1 returning *',
    [u.id],
  );
  res.json({ token: firmar(act[0]), role: act[0].rol, user: aUsuario(act[0]) });
}

// Reenviar el código de verificación (respuesta igual exista o no la cuenta).
async function reenviarCodigo(req, res) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const { rows } = await pool.query('select * from usuarios where lower(correo) = $1', [email]);
  const u = rows[0];

  if (u && u.activo && !u.correo_verificado) {
    try {
      await emitirCodigo(u, 'verificar');
    } catch (e) {
      console.error('Reenvío:', e.message);
    }
  }

  res.json({ ok: true });
}

// Olvidé mi contraseña: manda un código al correo. Misma respuesta exista o no la cuenta (no revela quién tiene cuenta).
// El administrador no se recupera por aquí: su clave sale de las variables del servidor (ADMIN_PASSWORD).
async function olvideContrasena(req, res) {
  if (!mail.configurado())
    return error(
      res,
      503,
      'La recuperación por correo no está disponible por ahora. Habla con el administrador.',
    );

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const { rows } = await pool.query('select * from usuarios where lower(correo) = $1', [email]);
  const u = rows[0];

  if (u && u.activo && u.rol !== ROLES.ADMIN) {
    try {
      await emitirCodigo(u, 'recuperar');
    } catch (e) {
      console.error('Recuperación:', e.message);
    }
  }

  res.json({ ok: true });
}

async function restablecerContrasena(req, res) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const clave = typeof req.body?.password === 'string' ? req.body.password : '';

  if (clave.length < 8 || clave.length > 72)
    return error(res, 400, 'La contraseña debe tener entre 8 y 72 caracteres.');

  const { rows } = await pool.query('select * from usuarios where lower(correo) = $1', [email]);
  const u = rows[0];

  const ok =
    u &&
    u.activo &&
    u.rol !== ROLES.ADMIN &&
    (await consumirCodigo(u.id, 'recuperar', req.body?.code));
  if (!ok) return error(res, 400, 'El código no es correcto o ya venció.');

  // Haber recibido el código demuestra que el correo es suyo: también queda verificado.
  await pool.query(
    'update usuarios set password_hash = $2, correo_verificado = true where id = $1',
    [u.id, await bcrypt.hash(clave, 10)],
  );
  res.json({ ok: true });
}

async function verPerfil(req, res) {
  const { rows } = await pool.query('select * from usuarios where id = $1', [req.uid]);
  if (!rows.length) return error(res, 401, 'Sesión no válida o vencida.');
  res.json(aUsuario(rows[0]));
}

const TIPOS_DOC = ['CC', 'CE', 'TI', 'PAS', 'PPT', 'NIT'];

const textoOpcional = (v, max) => {
  if (v === undefined || v === null) return { ok: true, valor: null };
  if (typeof v !== 'string') return { ok: false };
  const t = v.trim();
  if (t.length > max) return { ok: false };
  return { ok: true, valor: t || null };
};

// Editar mi perfil. La app envía el perfil completo: lo que viene vacío se borra.
async function editarPerfil(req, res) {
  const b = req.body || {};
  const nombre = typeof b.name === 'string' ? b.name.trim() : '';

  if (nombre.length < 2 || nombre.length > 60)
    return error(res, 400, 'Escribe tu nombre (entre 2 y 60 letras).');

  const apellidos = textoOpcional(b.lastName, 60);
  if (!apellidos.ok) return error(res, 400, 'Los apellidos son muy largos (máximo 60 letras).');

  let celular = null;

  if (b.phone !== undefined && b.phone !== null && String(b.phone).trim() !== '') {
    celular = celularColombiano(b.phone);

    if (!celular)
      return error(res, 400, 'Escribe un celular colombiano válido (10 números, empieza por 3).');
  }

  let tipoDoc = null;
  let numDoc = null;

  if (b.docType || b.docNumber) {
    tipoDoc = String(b.docType || '').toUpperCase();
    numDoc = String(b.docNumber || '').trim();
    if (!TIPOS_DOC.includes(tipoDoc)) return error(res, 400, 'Elige el tipo de documento.');

    if (!/^[A-Za-z0-9]{5,15}$/.test(numDoc))
      return error(
        res,
        400,
        'El número de documento debe tener entre 5 y 15 letras o números, sin puntos ni espacios.',
      );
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

  if (!direccion.ok || !barrio.ok || !ciudad.ok)
    return error(res, 400, 'Dirección, barrio o ciudad demasiado largos.');

  // Foto: imagen JPEG pequeña en base64 (la app la reduce). null = quitar la foto.
  let foto = null;

  if (b.photo) {
    if (
      typeof b.photo !== 'string' ||
      !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.photo) ||
      b.photo.length > 120000
    ) {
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
    [
      req.uid,
      nombre,
      apellidos.valor,
      celular,
      tipoDoc,
      numDoc,
      nacimiento,
      direccion.valor,
      barrio.valor,
      ciudad.valor,
      foto,
      acepta,
    ],
  );
  if (!rows.length) return error(res, 401, 'Sesión no válida o vencida.');
  res.json(aUsuario(rows[0]));
}

// Eliminar mi cuenta (derecho de supresión, Ley 1581 de 2012). Se borran los datos personales;
// los pedidos se conservan sin identificar a la persona (soporte contable).
async function eliminarMiCuenta(req, res) {
  const clave = typeof req.body?.password === 'string' ? req.body.password : '';
  const { rows } = await pool.query('select * from usuarios where id = $1', [req.uid]);

  if (!rows.length || !(await bcrypt.compare(clave, rows[0].password_hash)))
    return error(res, 401, 'Contraseña incorrecta.');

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
       where id = $1`,
      [req.uid, `eliminado-${req.uid}@eliminado.invalid`, noDa],
    );
    await cx.query('commit');
  } catch (e) {
    await cx.query('rollback');
    throw e;
  } finally {
    cx.release();
  }

  res.json({ ok: true });
}

module.exports = {
  registrar,
  iniciarSesion,
  verificarCorreo,
  reenviarCodigo,
  olvideContrasena,
  restablecerContrasena,
  verPerfil,
  editarPerfil,
  eliminarMiCuenta,
};
