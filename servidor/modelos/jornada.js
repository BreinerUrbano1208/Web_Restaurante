// Modelo de jornada: resumen y cierre de caja.
const { METODOS_PAGO } = require('../utilidades/validaciones');

const ACTIVOS = ['RECIBIDO', 'EN_PREPARACION', 'LISTO', 'EN_CAMINO'];

const suma = (filas, campo) =>
  Math.round(filas.reduce((s, f) => s + Number(f[campo] || 0), 0) * 100) / 100;

// Resumen de una jornada: las ventas cuentan solo pedidos ENTREGADOS de esa jornada.
// total = ventas. Las propinas (tips), el impuesto (inc) y los domicilios pagados por transferencia (deliveryFees) van aparte para no mezclarlos con las ventas.
async function resumenDe(db, jornadaId) {
  const r = (
    await db.query(
      `select count(*) filter (where estado = 'ENTREGADO')::int as pedidos,
            coalesce(sum(total) filter (where estado = 'ENTREGADO'), 0) as total,
            count(*) filter (where estado = 'CANCELADO')::int as cancelados,
            count(*) filter (where estado = any($2::text[]))::int as activos
       from pedidos where jornada_id = $1`,
      [jornadaId, ACTIVOS],
    )
  ).rows[0];

  const metodos = (
    await db.query(
      `select metodo_pago, count(*)::int as pedidos, sum(total) as total, sum(propina) as propinas, sum(inc) as inc,
            sum(coalesce((to_jsonb(pedidos) ->> 'valor_domicilio')::numeric, 0)) as domicilios -- 0 si aún falta la migración 014
       from pedidos where jornada_id = $1 and estado = 'ENTREGADO' group by metodo_pago`,
      [jornadaId],
    )
  ).rows;

  const total = Number(r.total);

  return {
    total,
    orders: r.pedidos,
    cancelled: r.cancelados,
    active: r.activos,
    tips: suma(metodos, 'propinas'),
    inc: suma(metodos, 'inc'),
    deliveryFees: suma(metodos, 'domicilios'),
    averageTicket: r.pedidos ? Math.round(total / r.pedidos) : 0,
    byMethod: METODOS_PAGO.map((m) => {
      const f = metodos.find((x) => x.metodo_pago === m);

      return {
        method: m,
        orders: f ? f.pedidos : 0,
        total: f ? Number(f.total) : 0,
        tips: f ? Number(f.propinas || 0) : 0,
        inc: f ? Number(f.inc || 0) : 0,
        deliveryFees: f ? Number(f.domicilios || 0) : 0,
      };
    }),
  };
}

const aJornada = (j, resumen) => ({
  id: j.id,
  open: j.cerrada_en === null,
  openedAt: j.abierta_en.getTime(),
  closedAt: j.cerrada_en ? j.cerrada_en.getTime() : null,
  openedBy: j.abierta_por,
  openedByName: j.abierta_por_nombre || null,
  openingCash: Number(j.caja_inicial || 0),
  note: j.nota || null,
  closedBy: j.cerrada_por,
  closedByName: j.cerrada_por_nombre || null,
  ...resumen,
});

module.exports = { suma, resumenDe, aJornada };
