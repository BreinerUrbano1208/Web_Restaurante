// Roles de la aplicación y la contraseña de cada uno.

const { ADMIN_PASSWORD, STAFF_PASSWORD, CAJERO_PASSWORD } = process.env;

const ROLES = {
  ADMIN: 'admin',
  COCINA: 'cocina',
  CAJERO: 'cajero',
  MESERO: 'mesero',
  CLIENTE: 'cliente',
};

// Contraseña de cada rol (también sirve para confirmar el cierre de la jornada).
const claveDe = (rol) =>
  ({ admin: ADMIN_PASSWORD, cocina: STAFF_PASSWORD, cajero: CAJERO_PASSWORD })[rol];

module.exports = { ROLES, claveDe };
