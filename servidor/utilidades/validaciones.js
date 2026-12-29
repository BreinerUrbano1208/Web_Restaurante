// Validaciones y limpieza de datos que usan varios módulos.
const crypto = require('crypto');

const METODOS_PAGO = ['EFECTIVO', 'TARJETA', 'NEQUI', 'DAVIPLATA', 'BREB'];

// Comparación de contraseñas en tiempo constante.
const igual = (a, b) => {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
};

// "platos", "PLATOS " y "Platos" -> "Platos"
function normalizarCategoria(valor) {
  const limpia = String(valor || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!limpia) return 'General';
  return limpia.charAt(0).toUpperCase() + limpia.slice(1).toLowerCase();
}

// Celular colombiano: 10 dígitos que empiezan por 3. Acepta +57 / 57 al inicio y separadores.
function celularColombiano(texto) {
  let n = typeof texto === 'string' ? texto.replace(/[\s\-().]/g, '') : '';
  if (n.startsWith('+')) n = n.slice(1);
  if (n.length === 12 && n.startsWith('57')) n = n.slice(2);
  return /^3\d{9}$/.test(n) ? n : null;
}

const parseId = (valor) => {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const numeroMesa = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 200 ? n : null;
};

const texto = (v, max) =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';

module.exports = {
  METODOS_PAGO,
  igual,
  normalizarCategoria,
  celularColombiano,
  parseId,
  numeroMesa,
  texto,
};
