// Inicio de sesión por contraseña de rol.
const jwt = require('jsonwebtoken');
const { ROLES } = require('../config/roles');
const { error } = require('../utilidades/respuestas');
const { igual } = require('../utilidades/validaciones');

const { ADMIN_PASSWORD, STAFF_PASSWORD, CAJERO_PASSWORD, JWT_SECRET } = process.env;

// El rol lo decide la contraseña: ADMIN_PASSWORD -> admin, CAJERO_PASSWORD -> cajero, STAFF_PASSWORD -> cocina.
// El campo "username" se acepta pero se ignora (así la app anterior sigue funcionando).
const intentos = new Map(); // ip -> { fallos, hasta }
const MAX_FALLOS = 5;
const BLOQUEO_MS = 5 * 60 * 1000;

function login(req, res) {
  const ip = req.ip;
  const reg = intentos.get(ip) || { fallos: 0, hasta: 0 };
  if (reg.hasta > Date.now()) return error(res, 429, 'Demasiados intentos. Espera unos minutos.');

  const { password } = req.body || {};
  let rol = null;

  if (typeof password === 'string' && password.length > 0) {
    if (igual(password, ADMIN_PASSWORD)) rol = ROLES.ADMIN;
    else if (CAJERO_PASSWORD && igual(password, CAJERO_PASSWORD)) rol = ROLES.CAJERO;
    else if (STAFF_PASSWORD && igual(password, STAFF_PASSWORD)) rol = ROLES.COCINA;
  }

  if (!rol) {
    reg.fallos += 1;

    if (reg.fallos >= MAX_FALLOS) {
      reg.hasta = Date.now() + BLOQUEO_MS;
      reg.fallos = 0;
    }

    intentos.set(ip, reg);
    return error(res, 401, 'Contraseña incorrecta.');
  }

  intentos.delete(ip);
  const token = jwt.sign({ rol }, JWT_SECRET, { expiresIn: '12h' });
  res.json({ token, role: rol });
}

module.exports = { login };
