// Modelo de repartidor.
const { celularColombiano } = require('../utilidades/validaciones');

const aRepartidor = (r) => ({
  id: r.id,
  code: r.codigo,
  name: r.nombre,
  phone: r.telefono,
  active: r.activo,
});

function validar(b, { parcial }) {
  const out = {};

  if (!parcial || b.code !== undefined) {
    const codigo = typeof b.code === 'string' ? b.code.trim().toUpperCase() : '';

    if (!/^[A-Z0-9-]{1,10}$/.test(codigo))
      return { fallo: 'El código debe tener de 1 a 10 letras, números o guiones (ej. R-07).' };

    out.codigo = codigo;
  }

  if (!parcial || b.name !== undefined) {
    const nombre = typeof b.name === 'string' ? b.name.trim().replace(/\s+/g, ' ') : '';

    if (nombre.length < 2 || nombre.length > 60)
      return { fallo: 'El nombre debe tener entre 2 y 60 caracteres.' };

    out.nombre = nombre;
  }

  if (!parcial || b.phone !== undefined) {
    const tel = celularColombiano(b.phone);

    if (!tel)
      return {
        fallo: 'El teléfono debe ser un celular colombiano de 10 dígitos (ej. 310 456 7890).',
      };

    out.telefono = tel;
  }

  if (b.active !== undefined) {
    if (typeof b.active !== 'boolean')
      return { fallo: 'El campo active debe ser verdadero o falso.' };

    out.activo = b.active;
  }

  return { out };
}

module.exports = { aRepartidor, validar };
