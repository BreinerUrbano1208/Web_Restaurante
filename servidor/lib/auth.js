const jwt = require('jsonwebtoken');
const { error, igual } = require('./helpers');

const { ADMIN_PASSWORD, STAFF_PASSWORD, CAJERO_PASSWORD, JWT_SECRET } = process.env;

const ROLES = { ADMIN: 'admin', COCINA: 'cocina', CAJERO: 'cajero', MESERO: 'mesero', CLIENTE: 'cliente' };

// Contraseña de cada rol (también sirve para confirmar el cierre de la jornada).
const claveDe = (rol) => ({ admin: ADMIN_PASSWORD, cocina: STAFF_PASSWORD, cajero: CAJERO_PASSWORD }[rol]);

// ---------- Login ----------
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
    if (reg.fallos >= MAX_FALLOS) { reg.hasta = Date.now() + BLOQUEO_MS; reg.fallos = 0; }
    intentos.set(ip, reg);
    return error(res, 401, 'Contraseña incorrecta.');
  }

  intentos.delete(ip);
  const token = jwt.sign({ rol }, JWT_SECRET, { expiresIn: '12h' });
  res.json({ token, role: rol });
}

// ---------- Protección de rutas ----------
// 401: no hay sesión válida. 403: hay sesión, pero el rol no alcanza.
const requireRole = (...permitidos) => (req, res, next) => {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  let datos;
  try {
    if (!token) throw new Error('sin token');
    datos = jwt.verify(token, JWT_SECRET);
  } catch {
    return error(res, 401, 'Sesión no válida o vencida.');
  }
  if (!permitidos.includes(datos.rol)) return error(res, 403, 'No tienes permiso para esta acción.');
  req.rol = datos.rol;
  req.uid = datos.uid;
  next();
};

// Cocina: prepara. Cajero: entrega, cancela y gestiona mesas. Administrador: todo.
const soloAdmin = requireRole(ROLES.ADMIN);
const cajeroAdmin = requireRole(ROLES.ADMIN, ROLES.CAJERO);
const personal = requireRole(ROLES.ADMIN, ROLES.CAJERO, ROLES.COCINA, ROLES.MESERO);
// Salón: mesero, cajero y administrador atienden mesas, llamados y reservas.
const salon = requireRole(ROLES.ADMIN, ROLES.CAJERO, ROLES.MESERO);
const soloCliente = requireRole(ROLES.CLIENTE);
// Cocina y administrador: el timbre para llamar al mesero.
const cocinaAdmin = requireRole(ROLES.ADMIN, ROLES.COCINA);
const cualquiera = requireRole(ROLES.ADMIN, ROLES.CAJERO, ROLES.COCINA, ROLES.MESERO, ROLES.CLIENTE);

module.exports = { login, soloAdmin, cajeroAdmin, salon, personal, soloCliente, cocinaAdmin, cualquiera, ROLES, claveDe };
