// Protección de rutas según el rol.
const jwt = require('jsonwebtoken');
const { ROLES } = require('../config/roles');
const { error } = require('../utilidades/respuestas');

const { JWT_SECRET } = process.env;

// 401: no hay sesión válida. 403: hay sesión, pero el rol no alcanza.
const requireRole =
  (...permitidos) =>
  (req, res, next) => {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    let datos;

    try {
      if (!token) throw new Error('sin token');
      datos = jwt.verify(token, JWT_SECRET);
    } catch {
      return error(res, 401, 'Sesión no válida o vencida.');
    }

    if (!permitidos.includes(datos.rol))
      return error(res, 403, 'No tienes permiso para esta acción.');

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

const cualquiera = requireRole(
  ROLES.ADMIN,
  ROLES.CAJERO,
  ROLES.COCINA,
  ROLES.MESERO,
  ROLES.CLIENTE,
);

module.exports = { soloAdmin, cajeroAdmin, personal, salon, soloCliente, cocinaAdmin, cualquiera };
