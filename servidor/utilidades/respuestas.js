// Respuestas de error y manejo de funciones asíncronas en las rutas.

const error = (res, codigo, mensaje) => res.status(codigo).json({ error: mensaje });

const asyncH = (fn) => (req, res, next) => fn(req, res, next).catch(next);

module.exports = { error, asyncH };
