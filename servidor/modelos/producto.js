// Modelo de producto.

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

function validarProducto(b) {
  if (!b || typeof b.title !== 'string' || !b.title.trim()) return 'El nombre es obligatorio.';
  const precio = Number(b.price);
  if (!Number.isFinite(precio) || precio <= 0) return 'El precio debe ser mayor a 0.';
  return null;
}

module.exports = { aProducto, validarProducto };
