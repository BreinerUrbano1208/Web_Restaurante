// Modelo de usuario: clientes y personal.
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { ROLES } = require('../config/roles');

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const aUsuario = (u) => ({
  id: u.id,
  name: u.nombre,
  lastName: u.apellidos || null,
  email: u.correo,
  phone: u.celular,
  role: u.rol,
  docType: u.tipo_documento || null,
  docNumber: u.numero_documento || null,
  birthDate: u.fecha_nacimiento
    ? new Date(u.fecha_nacimiento.getTime() - u.fecha_nacimiento.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 10)
    : null,
  address: u.direccion || null,
  neighborhood: u.barrio || null,
  city: u.ciudad || null,
  photo: u.foto || null,
  acceptedData: !!u.acepta_datos,
});

// El rol sale de la base de datos: el correo decide si es cliente, cajero, cocina o administrador.
const firmar = (u) =>
  jwt.sign({ rol: u.rol, uid: u.id }, process.env.JWT_SECRET, {
    expiresIn: u.rol === ROLES.CLIENTE ? '30d' : '12h',
  });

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
    [correo, hash],
  );
}

module.exports = { CORREO, aUsuario, firmar, asegurarAdmin };
