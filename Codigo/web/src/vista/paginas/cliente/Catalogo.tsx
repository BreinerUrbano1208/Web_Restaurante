import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icono from '../../componentes/comunes/Icono';
import { Tarjeta } from '../../componentes/tienda/Tienda';
import { Aviso, Hoja, Vacio } from '../../componentes/comunes/ui';
import { categoria } from '../../../modelo/reglas/categoria';
import {
  ETIQUETAS,
  filtrar,
  ORDENES,
  RANGOS,
  type Etiqueta,
  type Filtros,
  type Tienda,
} from '../../../modelo/reglas/tienda';
import { useTienda } from '../../../controlador/estado/tienda';

function PanelFiltros({
  t,
  f,
  poner,
  alternarCat,
}: {
  t: Tienda;
  f: Filtros;
  poner: (k: string, v: string) => void;
  alternarCat: (c: string) => void;
}) {
  return (
    <div className="panel-filtros">
      <div className="filtro-grupo">
        <h3>Categorías</h3>
        {t.categorias.map((c) => (
          <label key={c.nombre} className={`filtro-check tono-${categoria(c.nombre).tono}`}>
            <input
              type="checkbox"
              checked={f.cats.includes(c.nombre)}
              onChange={() => alternarCat(c.nombre)}
            />
            <span className="caja">
              <Icono n="check" size={13} />
            </span>
            <span className="txt">{c.nombre}</span>
            <small>{c.n}</small>
          </label>
        ))}
      </div>
      <div className="filtro-grupo">
        <h3>Precio</h3>
        {RANGOS.map((r) => (
          <label key={r.clave} className="filtro-check redondo">
            <input
              type="radio"
              name="rango"
              checked={f.rango === r.clave}
              onChange={() => poner('rango', f.rango === r.clave ? '' : r.clave)}
              onClick={() => f.rango === r.clave && poner('rango', '')}
            />
            <span className="caja" />
            <span className="txt">{r.texto}</span>
          </label>
        ))}
      </div>
      <div className="filtro-grupo">
        <h3>Destacados</h3>
        <div className="chips" style={{ marginBottom: 0 }}>
          {(Object.keys(ETIQUETAS) as Etiqueta[]).map((e) => (
            <button
              key={e}
              className={f.tag === e ? 'sel' : ''}
              onClick={() => poner('tag', f.tag === e ? '' : e)}
            >
              {ETIQUETAS[e]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// Todo el menú, como el catálogo de una tienda en línea: filtros a la izquierda, resultados a la derecha.
export default function Catalogo() {
  const { tienda, error, recargar } = useTienda();
  const [params, setParams] = useSearchParams();
  const [filtrosMovil, setFiltrosMovil] = useState(false);

  const f: Filtros = {
    q: params.get('q') ?? '',
    cats: params.getAll('cat').filter(Boolean),
    rango: params.get('rango') ?? '',
    tag: params.get('tag') ?? '',
    orden: params.get('orden') ?? 'recomendado',
  };

  const poner = (k: string, v: string) => {
    const n = new URLSearchParams(params);

    if (v) n.set(k, v);
    else n.delete(k);

    setParams(n, { replace: true });
  };

  const alternarCat = (c: string) => {
    const n = new URLSearchParams(params);
    const cats = n.getAll('cat');
    n.delete('cat');

    for (const x of cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c])
      n.append('cat', x);

    setParams(n, { replace: true });
  };

  const limpiar = () =>
    setParams(new URLSearchParams(f.orden !== 'recomendado' ? { orden: f.orden } : {}), {
      replace: true,
    });

  const lista = useMemo(() => (tienda ? filtrar(tienda, f) : []), [tienda, params.toString()]);

  const activos = [
    ...f.cats.map((c) => ({ k: `cat-${c}`, texto: c, quitar: () => alternarCat(c) })),
    ...(f.rango
      ? [
          {
            k: 'r',
            texto: RANGOS.find((r) => r.clave === f.rango)?.texto ?? '',
            quitar: () => poner('rango', ''),
          },
        ]
      : []),
    ...(f.tag
      ? [{ k: 't', texto: ETIQUETAS[f.tag as Etiqueta] ?? f.tag, quitar: () => poner('tag', '') }]
      : []),
    ...(f.q ? [{ k: 'q', texto: `“${f.q}”`, quitar: () => poner('q', '') }] : []),
  ];

  const titulo =
    f.cats.length === 1 ? f.cats[0] : f.q ? `Resultados para “${f.q}”` : 'Todo el menú';

  return (
    <>
      <nav className="migas" aria-label="Ruta">
        <Link to="/menu">Inicio</Link>
        <Icono n="chevron" size={14} />
        <span>{titulo}</span>
      </nav>
      <div className="catalogo">
        <aside className="catalogo-filtros solo-pc" aria-label="Filtros">
          <div className="linea" style={{ marginBottom: 6 }}>
            <h2 style={{ fontSize: '1.15rem' }}>Filtrar</h2>
            {activos.length > 0 && (
              <button className="btn btn-texto btn-chico" onClick={limpiar}>
                Limpiar
              </button>
            )}
          </div>
          {tienda && <PanelFiltros t={tienda} f={f} poner={poner} alternarCat={alternarCat} />}
        </aside>

        <section style={{ minWidth: 0 }}>
          <div className="catalogo-cabeza">
            <div>
              <h1 key={titulo} className="entra">
                {titulo}
              </h1>
              <p className="muted">
                {tienda
                  ? `${lista.length} ${lista.length === 1 ? 'producto' : 'productos'}`
                  : 'Cargando…'}
              </p>
            </div>
            <div className="catalogo-herramientas">
              <label className="buscador">
                <Icono n="buscar" size={18} />
                <input
                  type="search"
                  placeholder="Buscar en el menú…"
                  value={f.q}
                  onChange={(e) => poner('q', e.target.value)}
                  aria-label="Buscar"
                />
              </label>
              <button className="btn btn-borde solo-movil" onClick={() => setFiltrosMovil(true)}>
                <Icono n="ajustes" size={18} /> Filtrar
                {activos.length ? ` (${activos.length})` : ''}
              </button>
              <label className="ordenar">
                <span>Ordenar</span>
                <select
                  value={f.orden}
                  onChange={(e) =>
                    poner('orden', e.target.value === 'recomendado' ? '' : e.target.value)
                  }
                >
                  {ORDENES.map((o) => (
                    <option key={o.clave} value={o.clave}>
                      {o.texto}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {activos.length > 0 && (
            <div className="filtros-activos">
              {activos.map((a) => (
                <button key={a.k} onClick={a.quitar}>
                  {a.texto} <Icono n="cerrar" size={14} />
                </button>
              ))}
              <button className="limpiar" onClick={limpiar}>
                Limpiar todo
              </button>
            </div>
          )}

          {error && (
            <Aviso>
              {error}{' '}
              <button className="btn btn-texto btn-chico" onClick={recargar}>
                Reintentar
              </button>
            </Aviso>
          )}
          {!tienda && (
            <div className="grilla-tienda">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="esqueleto" style={{ height: 300 }} />
              ))}
            </div>
          )}
          {tienda && lista.length === 0 && (
            <Vacio icono="buscar">
              <strong>No hay productos con esos filtros</strong>
              <button className="btn btn-suave btn-chico" onClick={limpiar}>
                Quitar filtros
              </button>
            </Vacio>
          )}
          <div className="grilla-tienda">
            {lista.map((p, i) => (
              <Tarjeta key={p.id} p={p} i={i} />
            ))}
          </div>
        </section>
      </div>

      {filtrosMovil && tienda && (
        <Hoja
          titulo="Filtrar"
          icono="ajustes"
          cerrar={() => setFiltrosMovil(false)}
          pie={
            <>
              <button className="btn btn-borde" onClick={limpiar}>
                Limpiar
              </button>
              <button
                className="btn btn-primario"
                style={{ flex: 1 }}
                onClick={() => setFiltrosMovil(false)}
              >
                Ver {lista.length} productos
              </button>
            </>
          }
        >
          <PanelFiltros t={tienda} f={f} poner={poner} alternarCat={alternarCat} />
        </Hoja>
      )}
    </>
  );
}
