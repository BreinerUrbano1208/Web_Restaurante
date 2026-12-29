import { useMemo, useState } from 'react';
import { publico } from '../../../modelo/api/endpoints';
import type { Eleccion } from '../../../modelo/api/types';
import { dinero } from '../../../modelo/reglas/format';
import { useAccion, useDatos } from '../../../controlador/hooks/hooks';
import { ADICION, MAX_ADICIONES } from '../../../modelo/reglas/personalizar';
import { esAdicion } from '../../../modelo/reglas/tienda';
import Icono from '../comunes/Icono';
import { Aviso, Hoja } from '../comunes/ui';

/** Flecha que abre las adiciones de un plato. Va antes del precio, junto a las observaciones. */
export function FlechaAdiciones({
  nombre,
  tiene,
  abrir,
}: {
  nombre: string;
  tiene: boolean;
  abrir: () => void;
}) {
  return (
    <button
      type="button"
      className={`lleva-nota-btn adic-btn ${tiene ? 'tiene' : ''}`}
      aria-haspopup="dialog"
      aria-label={`Adiciones de ${nombre}`}
      title="Adiciones de este producto"
      onClick={abrir}
    >
      <Icono n="abajo" size={20} />
    </button>
  );
}

const huella = (es: Eleccion[]) =>
  es
    .map((e) => e.option)
    .sort()
    .join('|');

/**
 * Ventana con todas las adiciones para un plato. `unidades`: lo que ya tiene cada uno (2× filete = dos listas).
 * Si hay más de uno, primero se elige a cuál. `guardar` recibe cómo queda cada unidad.
 */
export default function Adiciones({
  nombre,
  unidades,
  cerrar,
  guardar,
}: {
  nombre: string;
  unidades: Eleccion[][];
  cerrar: () => void;
  guardar: (unidades: Eleccion[][]) => Promise<unknown> | void;
}) {
  const { datos: productos, error: sinMenu } = useDatos(publico.productos);
  // Se queda con lo que había al abrir: la cuenta se actualiza sola y no debe borrar lo que se elige.
  const [antes] = useState(unidades);
  const [quedan, setQuedan] = useState(unidades);
  const [cual, setCual] = useState<number | null>(unidades.length === 1 ? 0 : null);
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();

  const lista = useMemo(() => {
    const menu = (productos ?? [])
      .filter(esAdicion)
      .map((p) => ({ group: ADICION, option: p.title, price: p.price }));

    // Las que ya tiene salen aunque hoy no estén en el menú, para poder quitarlas.
    for (const e of antes.flat())
      if (productos && !menu.some((m) => m.option === e.option)) menu.push(e);

    return menu.sort((a, b) => a.option.localeCompare(b.option, 'es'));
  }, [productos, antes]);

  const suma = (es: Eleccion[]) => es.reduce((s, e) => s + e.price, 0);
  const cambio = quedan.some((es, i) => huella(es) !== huella(antes[i]));
  const diferencia = quedan.reduce((s, es, i) => s + suma(es) - suma(antes[i]), 0);
  const actuales = cual === null ? [] : quedan[cual];

  const poner = (e: Eleccion, mas: boolean) => {
    if (cual === null) return;
    setError(null);

    setQuedan((q) =>
      q.map((es, i) => {
        if (i !== cual) return es;

        if (mas)
          return es.length >= MAX_ADICIONES
            ? es
            : [...es, es.find((x) => x.option === e.option) ?? e];

        const j = es.findIndex((x) => x.option === e.option);
        return es.filter((_, k) => k !== j);
      }),
    );
  };

  const aceptar = () =>
    ejecutar(async () => {
      await guardar(quedan);
      cerrar();
    }, setError);

  return (
    <Hoja
      titulo="Adiciones"
      sub={nombre}
      cerrar={cerrar}
      chica
      pie={
        <button
          className="btn btn-primario btn-grande"
          disabled={ocupado || !cambio}
          onClick={aceptar}
        >
          Guardar
          {diferencia !== 0 && ` · ${diferencia > 0 ? '+' : '−'}${dinero(Math.abs(diferencia))}`}
        </button>
      }
    >
      <div className="adic">
        {unidades.length > 1 && (
          <div className="adic-cual" role="group" aria-label="¿A cuál se le agrega?">
            <span>¿A cuál se le agrega?</span>
            <div>
              {quedan.map((es, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={cual === i}
                  className={cual === i ? 'sel' : ''}
                  onClick={() => setCual(i)}
                >
                  {nombre} {i + 1}
                  {es.length > 0 && (
                    <small>
                      {es.length} {es.length === 1 ? 'adición' : 'adiciones'}
                    </small>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
        {error && <Aviso>{error}</Aviso>}
        {cual !== null &&
          (sinMenu && !productos ? (
            <Aviso>No pudimos cargar las adiciones. {sinMenu}</Aviso>
          ) : !productos ? (
            <div className="esqueleto" style={{ height: 200 }} />
          ) : lista.length === 0 ? (
            <p className="muted">No hay adiciones disponibles en el menú.</p>
          ) : (
            <ul className="adic-lista">
              {lista.map((e) => {
                const n = actuales.filter((x) => x.option === e.option).length;

                return (
                  <li key={e.option} className={n ? 'sel' : ''}>
                    <button
                      type="button"
                      className="adic-toque"
                      onClick={() => poner(e, true)}
                      aria-label={`Agregar ${e.option}, ${dinero(e.price)}`}
                    >
                      <strong>{e.option}</strong>
                      <span>+{dinero(e.price)}</span>
                      {n === 0 && (
                        <i aria-hidden>
                          <Icono n="mas" size={16} />
                        </i>
                      )}
                    </button>
                    {n > 0 && (
                      <>
                        <button
                          type="button"
                          className="adic-paso"
                          onClick={() => poner(e, false)}
                          aria-label={`Quitar ${e.option}`}
                        >
                          <Icono n="menos" size={16} />
                        </button>
                        <b aria-live="polite">{n}</b>
                        <button
                          type="button"
                          className="adic-paso"
                          onClick={() => poner(e, true)}
                          aria-label={`Otra ${e.option}`}
                        >
                          <Icono n="mas" size={16} />
                        </button>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          ))}
      </div>
    </Hoja>
  );
}
