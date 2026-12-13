const crypto = require('crypto');

const METODOS_PAGO = ['EFECTIVO', 'TARJETA', 'NEQUI', 'DAVIPLATA', 'BREB'];

const error = (res, codigo, mensaje) => res.status(codigo).json({ error: mensaje });

const asyncH = (fn) => (req, res, next) => fn(req, res, next).catch(next);

// Comparación de contraseñas en tiempo constante.
const igual = (a, b) => {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
};

// "platos", "PLATOS " y "Platos" -> "Platos"
function normalizarCategoria(valor) {
  const limpia = String(valor || '').replace(/\s+/g, ' ').trim();
  if (!limpia) return 'General';
  return limpia.charAt(0).toUpperCase() + limpia.slice(1).toLowerCase();
}

const aProducto = (r) => ({
  id: r.id,
  title: r.titulo,
  description: r.descripcion,
  category: r.categoria,
  price: Number(r.precio),
  imageUrl: r.imagen_url,
  available: r.disponible,
  options: r.opciones || null,
});

// Limitador simple en memoria: máximo `max` eventos por `ventanaMs` para cada IP.
function limitador(max, ventanaMs, mensaje) {
  const registros = new Map();
  setInterval(() => {
    const ahora = Date.now();
    for (const [ip, lista] of registros) {
      const vigentes = lista.filter((t) => ahora - t < ventanaMs);
      if (vigentes.length) registros.set(ip, vigentes); else registros.delete(ip);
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

// Celular colombiano: 10 dígitos que empiezan por 3. Acepta +57 / 57 al inicio y separadores.
function celularColombiano(texto) {
  let n = typeof texto === 'string' ? texto.replace(/[\s\-().]/g, '') : '';
  if (n.startsWith('+')) n = n.slice(1);
  if (n.length === 12 && n.startsWith('57')) n = n.slice(2);
  return /^3\d{9}$/.test(n) ? n : null;
}

module.exports = { celularColombiano, METODOS_PAGO, error, asyncH, igual, normalizarCategoria, aProducto, limitador };
