import { useEffect, useState, type ReactNode } from 'react';
import type { ItemPedido, Pedido } from '../../../modelo/api/types';
import { esBebida } from '../../../modelo/reglas/categoria';
import { dondeEs, hora, numPedido } from '../../../modelo/reglas/format';
import { juntarItems } from '../../../modelo/reglas/juntarItems';
import type { CambioCocina } from '../../../modelo/reglas/notasCocina';
import Frases from './Frases';
import Icono from '../comunes/Icono';

// Lo que cocina va marcando como hecho, por pedido (el número de cada línea, para que no se corra si quitan un producto). Se guarda en este navegador para que no se pierda al recargar.
const CLAVE = 'restapp.cocina.hechos';

const leer = (): Record<string, number[]> => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) || '{}');
  } catch {
    return {};
  }
};

function guardar(id: number, hechos: number[]) {
  const todo = leer();

  if (hechos.length) todo[id] = hechos;
  else delete todo[id];

  // Solo se guardan los pedidos recientes, para que no crezca sin fin.
  const ids = Object.keys(todo)
    .map(Number)
    .sort((a, b) => b - a);
  for (const viejo of ids.slice(200)) delete todo[viejo];
  localStorage.setItem(CLAVE, JSON.stringify(todo));
}

/** Número de la línea dentro del pedido. */
const lineaDe = (p: Pedido, it: ItemPedido) => it.lineId ?? p.items.indexOf(it);

/** Cronómetro de la plancha: suma segundo a segundo desde que el pedido pasó a preparación. */
function Cronometro({ desde }: { desde: number }) {
  const [ahora, setAhora] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const s = Math.max(0, Math.floor((ahora - desde) / 1000));
  const dos = (n: number) => String(n).padStart(2, '0');

  const texto =
    s >= 3600
      ? `${Math.floor(s / 3600)}:${dos(Math.floor(s / 60) % 60)}:${dos(s % 60)}`
      : `${dos(Math.floor(s / 60))}:${dos(s % 60)}`;

  return (
    <span
      className="comanda-crono"
      role="timer"
      aria-label={`En plancha hace ${Math.floor(s / 60)} minutos`}
    >
      <Icono n="fuego" size={14} />
      {texto}
    </span>
  );
}

// Comanda de cocina, simple y todas iguales: dónde va y la hora, el número de pedido,
// los productos con su descripción (cada uno con su chulo) y el botón.
// Si una mesa pide algo más, se junta en la misma comanda: lo agregado va con las letras en otro color.
// Si le cambian una observación o le quitan un producto cuando ya está en cocina, avisa arriba hasta que toquen «Visto».
export default function Comanda({
  ps,
  agregados,
  children,
  cambios = [],
  cambiosVistos,
}: {
  ps: Pedido[];
  agregados: Set<number>;
  children?: ReactNode;
  cambios?: CambioCocina[];
  cambiosVistos?: () => void;
}) {
  const quitados = cambios.flatMap((c) => c.quitados);
  const adiciones = cambios.flatMap((c) => c.adiciones);
  const p = ps[0];

  const [hechos, setHechos] = useState<Record<number, number[]>>(() => {
    const t = leer();
    return Object.fromEntries(ps.map((x) => [x.id, t[x.id] ?? []]));
  });

  const marcar = (partes: { p: Pedido; it: ItemPedido }[], hecho: boolean) => {
    const cambio: Record<number, number[]> = {};

    for (const { p: x, it } of partes) {
      const sin = (cambio[x.id] ?? hechos[x.id] ?? []).filter((l) => l !== lineaDe(x, it));
      cambio[x.id] = hecho ? [...sin, lineaDe(x, it)] : sin;
    }

    setHechos((h) => ({ ...h, ...cambio }));
    for (const [id, v] of Object.entries(cambio)) guardar(Number(id), v);
  };

  const activo = p.status === 'RECIBIDO' || p.status === 'EN_PREPARACION';

  // Todos los productos de la mesa juntos; las bebidas siempre al final.
  // Los iguales van en una sola línea (2×). Lo que ya tiene chulo no se mezcla con lo que falta por hacer.
  const items = juntarItems(ps, (x, it) =>
    activo && (hechos[x.id] ?? []).includes(lineaDe(x, it)) ? 'hecho' : '',
  ).map((g) => ({
    ...g,
    hecho: g.clave.endsWith('~hecho'),
    nuevos: g.partes.filter((x) => agregados.has(x.p.id)).reduce((s, x) => s + x.it.quantity, 0),
  }));

  const orden = [
    ...items.filter((x) => !esBebida(x.it.category)),
    ...items.filter((x) => esBebida(x.it.category)),
  ];
  const enPlancha = ps.map((x) => x.prepStartedAt).filter((t): t is number => !!t);
  const notas = ps.filter((x) => x.note);

  return (
    <article
      className={`pedido comanda ${ps.every((x) => agregados.has(x.id)) && !p.servedAt ? 'comanda-agregada' : ''} ${cambios.length ? 'comanda-cambio' : ''}`}
    >
      {cambios.length > 0 && (
        <div className="comanda-aviso-nota" role="alert">
          <Icono n={quitados.length ? 'alerta' : 'nota'} size={18} />
          <div>
            {quitados.length > 0 && (
              <strong>
                Ya no va: <s>{quitados.join(', ')}</s>
              </strong>
            )}
            {adiciones.length > 0 && <strong>Adición nueva: {adiciones.join(', ')}</strong>}
            {cambios.some((c) => c.nota) && <strong>Cambió la observación</strong>}
          </div>
          <button type="button" onClick={cambiosVistos}>
            Visto
          </button>
        </div>
      )}
      <div className="comanda-cabeza">
        <strong className="comanda-donde">{dondeEs(p)}</strong>
        <span className="comanda-hora">{hora(p.createdAt)}</span>
      </div>
      {/* Para llevar y domicilio: de quién es, para no confundir las bolsas. */}
      {p.type !== 'mesa' && p.customerName && <p className="comanda-cliente">{p.customerName}</p>}
      <div className="comanda-fila">
        <span className="comanda-num">
          {ps.length > 1 ? 'Pedidos ' : 'Pedido '}
          {ps.map((x, n) => (
            <span key={x.id} className={agregados.has(x.id) ? 'comanda-de-agregado' : ''}>
              {n > 0 && ' + '}
              {numPedido(x.id)}
            </span>
          ))}
          {agregados.has(p.id) && ps.length === 1 ? ' · agregado' : ''}
        </span>
        {p.status === 'EN_PREPARACION' && enPlancha.length > 0 && (
          <Cronometro desde={Math.min(...enPlancha)} />
        )}
      </div>
      <ul className="comanda-items">
        {orden.map(({ clave, it, partes, hecho, nuevos }) => {
          const agregado = nuevos === it.quantity;

          return (
            <li
              key={clave}
              className={`${hecho ? 'hecho' : ''} ${agregado ? 'comanda-de-agregado' : ''}`}
            >
              <b>{it.quantity}×</b>{' '}
              <span className="comanda-prod">
                {it.name}
                {nuevos > 0 && !agregado && (
                  <small className="comanda-de-agregado">
                    {' '}
                    ({nuevos} {nuevos === 1 ? 'agregado' : 'agregados'})
                  </small>
                )}
                <Frases c={it.custom} />
              </span>
              {activo && (
                <button
                  type="button"
                  className="comanda-chulo"
                  role="checkbox"
                  aria-checked={hecho}
                  onClick={() => marcar(partes, !hecho)}
                  aria-label={`${it.quantity} ${it.name}: ${hecho ? 'hecho' : 'por hacer'}`}
                  title={hecho ? 'Quitar marca' : 'Marcar como hecho'}
                >
                  <Icono n="check" size={16} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {notas.map((x) => (
        <p
          key={x.id}
          className={`comanda-nota ${agregados.has(x.id) ? 'comanda-de-agregado' : ''}`}
        >
          <b>Nota del pedido{ps.length > 1 && ` ${numPedido(x.id)}`}:</b> {x.note}
        </p>
      ))}
      {children && <div className="comanda-accion">{children}</div>}
    </article>
  );
}
