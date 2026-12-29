// Avisos cuando cambia el estado de un pedido.
const pool = require('../config/db');
const { ROLES } = require('../config/roles');
const push = require('./avisos');

// Avisa al cliente dueño del pedido; si cocina lo dejó LISTO, también avisa al cajero.
async function avisarCambio(id, estado) {
  try {
    const { rows } = await pool.query(
      'select usuario_id, tipo, numero_mesa from pedidos where id = $1',
      [id],
    );
    if (!rows.length) return;
    push.avisarEstadoCliente(rows[0].usuario_id, id, estado);

    if (estado === 'LISTO') {
      const donde = rows[0].tipo === 'mesa' ? `Mesa ${rows[0].numero_mesa}` : rows[0].tipo;

      push.avisarRoles([ROLES.CAJERO, ROLES.MESERO], {
        titulo: 'Pedido listo',
        texto: `#${id} (${donde}) está listo`,
        datos: { tipo: 'listo', pedidoId: id },
      });
    }
  } catch (e) {
    console.error('avisarCambio:', e.message);
  }
}

module.exports = { avisarCambio };
