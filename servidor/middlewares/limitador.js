// Límite de peticiones por IP.
const { error } = require('../utilidades/respuestas');

// Limitador simple en memoria: máximo `max` eventos por `ventanaMs` para cada IP.
function limitador(max, ventanaMs, mensaje) {
  const registros = new Map();

  setInterval(() => {
    const ahora = Date.now();

    for (const [ip, lista] of registros) {
      const vigentes = lista.filter((t) => ahora - t < ventanaMs);

      if (vigentes.length) registros.set(ip, vigentes);
      else registros.delete(ip);
    }
  }, ventanaMs).unref();

  return (req, res, next) => {
    const ahora = Date.now();
    const lista = (registros.get(req.ip) || []).filter((t) => ahora - t < ventanaMs);
    if (lista.length >= max) return error(res, 429, mensaje);
    lista.push(ahora);
    registros.set(req.ip, lista);
    next();
  };
}

module.exports = { limitador };
