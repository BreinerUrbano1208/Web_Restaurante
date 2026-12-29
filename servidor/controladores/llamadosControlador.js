// Llamados de las mesas y timbre de cocina.
const pool = require('../config/db');
const { ROLES } = require('../config/roles');
const { EN_COCINA: ACTIVOS } = require('../modelos/pedido');
const push = require('../servicios/avisos');
const { error } = require('../utilidades/respuestas');
const { parseId, texto } = require('../utilidades/validaciones');

async function llamarMesero(req, res) {
  const mesa = Number(req.body?.tableNumber);
  const tipo = req.body?.type;
  if (!Number.isInteger(mesa) || mesa < 1 || mesa > 200) return error(res, 400, 'Mesa no válida.');

  if (!['mesero', 'cuenta'].includes(tipo))
    return error(res, 400, 'Elige llamar al mesero o pedir la cuenta.');

  const tiene = await pool.query(
    `select 1 from pedidos where tipo = 'mesa' and numero_mesa = $1 and usuario_id = $2 and estado = any($3::text[]) limit 1`,
    [mesa, req.uid, ACTIVOS],
  );
  if (!tiene.rowCount) return error(res, 409, 'Primero haz un pedido en esta mesa.');

  const ya = await pool.query(
    "select id from llamados where numero_mesa = $1 and tipo = $2 and estado = 'PENDIENTE'",
    [mesa, tipo],
  );
  if (ya.rowCount) return res.json({ id: ya.rows[0].id, already: true });

  const { rows } = await pool.query(
    'insert into llamados (numero_mesa, tipo, usuario_id) values ($1, $2, $3) returning id',
    [mesa, tipo, req.uid],
  );
  res.status(201).json({ id: rows[0].id, already: false });
  const m = await pool.query('select mesero_id from mesas where numero = $1', [mesa]);
  const titulo = tipo === 'cuenta' ? `Mesa ${mesa} pide la cuenta` : `Mesa ${mesa} te llama`;

  if (m.rows[0]?.mesero_id)
    push.avisarUsuario(m.rows[0].mesero_id, {
      titulo,
      texto: 'Toca para abrir Mi salón.',
      datos: { tipo: 'llamado' },
    });

  push.avisarRoles([ROLES.CAJERO, ROLES.ADMIN], {
    titulo,
    texto: 'Toca para abrir Mi salón.',
    datos: { tipo: 'llamado' },
  });
}

// Los llamados pendientes de la mesa (para que el cliente vea que ya avisó).
async function verMisLlamados(req, res) {
  const mesa = Number(req.query.table);

  const { rows } = await pool.query(
    "select id, tipo from llamados where numero_mesa = $1 and estado = 'PENDIENTE' and usuario_id = $2",
    [mesa, req.uid],
  );
  res.json(rows.map((r) => ({ id: r.id, type: r.tipo })));
}

async function atenderLlamado(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');

  const r = await pool.query(
    "update llamados set estado = 'ATENDIDO', atendido_en = now() where id = $1 and estado = 'PENDIENTE' returning usuario_id, tipo",
    [id],
  );
  if (!r.rowCount) return error(res, 409, 'Este llamado ya se atendió.');
  res.json({ ok: true });

  push.avisarUsuario(r.rows[0].usuario_id, {
    titulo: r.rows[0].tipo === 'cuenta' ? 'Ya te llevamos la cuenta' : 'Ya vamos a tu mesa',
    texto:
      r.rows[0].tipo === 'cuenta' ? 'Un mesero va con tu cuenta.' : 'Un mesero va para tu mesa.',
    datos: { tipo: 'llamado' },
  });
}

// Cocina (o el administrador) toca el timbre y les suena a meseros, cajeros y administrador.
// Vive solo en memoria unos minutos: es un aviso del momento, no un registro.
const TIMBRE_DURA_MS = 10 * 60 * 1000;
let timbres = [];
let ultimoTimbre = 0;

const recientes = () => {
  timbres = timbres.filter((t) => Date.now() - t.at < TIMBRE_DURA_MS);
  return timbres;
};

async function tocarTimbre(req, res) {
  const motivo = texto(req.body?.reason, 80);
  // Dos toques en menos de 0,1 s cuentan como uno; después se puede volver a llamar.
  const ultimo = recientes().at(-1);
  if (ultimo && Date.now() - ultimo.at < 100) return res.json({ ...ultimo, already: true });
  const u = await pool.query('select nombre from usuarios where id = $1', [req.uid]);

  const t = {
    id: ++ultimoTimbre,
    at: Date.now(),
    by: u.rows[0]?.nombre || 'Cocina',
    reason: motivo || null,
  };
  timbres.push(t);
  res.status(201).json({ ...t, already: false });

  push.avisarRoles([ROLES.MESERO, ROLES.CAJERO, ROLES.ADMIN], {
    titulo: 'Cocina te llama',
    texto: motivo || 'Pasa por la cocina, por favor.',
    datos: { tipo: 'cocina' },
  });
}

// Los timbres de los últimos minutos (la web del personal los revisa cada pocos segundos).
async function verTimbres(req, res) {
  res.json(recientes());
}

module.exports = {
  llamarMesero,
  verMisLlamados,
  atenderLlamado,
  tocarTimbre,
  verTimbres,
};
