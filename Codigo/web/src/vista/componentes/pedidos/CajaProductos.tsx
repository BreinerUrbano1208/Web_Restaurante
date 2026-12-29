import { useEffect, useMemo, useRef, useState } from 'react';
import { publico } from '../../../modelo/api/endpoints';
import type { Personalizacion, Producto } from '../../../modelo/api/types';
import { categoria, ordenCategorias } from '../../../modelo/reglas/categoria';
import { useDeslizarLado } from '../../../controlador/hooks/deslizarLado';
import { dinero } from '../../../modelo/reglas/format';
import { useDatos } from '../../../controlador/hooks/hooks';
import { esPersonalizable, exigeEleccion } from '../../../modelo/reglas/personalizar';
import ElegirOpciones from './ElegirOpciones';
import Icono from '../comunes/Icono';
import { Imagen } from '../comunes/ui';

// Productos a la vista para la caja (en PC): se toca uno y se suma a la cuenta de la derecha.
// Los que piden elegir sabor o tamaño abren primero sus opciones.
export default function CajaProductos({
  agregar,
  cuantos,
}: {
  agregar: (p: Producto, extra: Personalizacion | null) => void;
  cuantos: (id: number) => number;
}) {
  const deslizarCats = useDeslizarLado<HTMLDivElement>();
  const { datos: productos } = useDatos(publico.productos);
  const [buscar, setBuscar] = useState('');
  const [cat, setCat] = useState('Todo');
  const [eligiendo, setEligiendo] = useState<Producto | null>(null);
  // En PC, la caja ocupa justo lo que queda de pantalla: así solo se desliza la cuadrícula de productos.
  const caja = useRef<HTMLElement>(null);

  useEffect(() => {
    const pos = caja.current?.parentElement;
    if (!pos || !pos.classList.contains('caja-pos')) return;

    const medir = () => {
      const arriba = pos.getBoundingClientRect().top + window.scrollY;
      pos.style.setProperty('--alto-caja', `${Math.max(420, window.innerHeight - arriba - 18)}px`);
    };

    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(document.body);
    window.addEventListener('resize', medir);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', medir);
    };
  }, []);

  const cats = useMemo(
    () => ['Todo', ...[...new Set((productos ?? []).map((p) => p.category))].sort(ordenCategorias)],
    [productos],
  );

  const visibles = useMemo(
    () =>
      (productos ?? [])
        .filter(
          (p) =>
            (cat === 'Todo' || p.category === cat) &&
            p.title.toLowerCase().includes(buscar.trim().toLowerCase()),
        )
        .sort((a, b) => ordenCategorias(a.category, b.category)),
    [productos, buscar, cat],
  );

  return (
    <section ref={caja} className="caja-productos" aria-label="Productos">
      <div className="caja-filtros">
        <label className="buscador">
          <Icono n="buscar" size={18} />
          <input
            type="search"
            placeholder="Busca salchipapas, perros, hamburguesas…"
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
          />
        </label>
        <div className="chips chips-lado" style={{ marginBottom: 0 }} ref={deslizarCats}>
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={c === cat}
              className={c === cat ? 'sel' : ''}
              onClick={() => setCat(c)}
            >
              {c}
            </button>
          ))}
        </div>
      </div>
      {!productos ? (
        <div className="esqueleto" style={{ height: 320 }} />
      ) : visibles.length === 0 ? (
        <p className="muted" style={{ padding: '24px 4px' }}>
          No hay productos con «{buscar}».
        </p>
      ) : (
        <div className="caja-grid">
          {visibles.map((p) => {
            const n = cuantos(p.id);

            return (
              <div key={p.id} className="caja-prod">
                <button
                  type="button"
                  className="caja-prod-toque"
                  onClick={() => (exigeEleccion(p) ? setEligiendo(p) : agregar(p, null))}
                  aria-label={`Agregar ${p.title}, ${dinero(p.price)}`}
                >
                  <span className={`caja-prod-arte tono-${categoria(p.category).tono}`}>
                    <Imagen
                      src={p.imageUrl}
                      alt=""
                      cat={p.category}
                      nombre={p.title}
                      desc={p.description}
                    />
                  </span>
                  <span className="caja-prod-info">
                    <small>{p.category}</small>
                    <strong>{p.title}</strong>
                    <span className="caja-prod-fila">
                      <b>{dinero(p.price)}</b>
                      <span className="caja-mas" aria-hidden>
                        {n > 0 ? n : <Icono n="mas" size={18} />}
                      </span>
                    </span>
                  </span>
                </button>
                {esPersonalizable(p) && (
                  <button
                    type="button"
                    className="caja-prod-editar"
                    onClick={() => setEligiendo(p)}
                    aria-label={`Personalizar ${p.title}`}
                    title="Sabor, adiciones o quitar ingredientes"
                  >
                    <Icono n="editar" size={16} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {eligiendo && (
        <ElegirOpciones
          p={eligiendo}
          cerrar={() => setEligiendo(null)}
          listo={(extra) => {
            agregar(eligiendo, extra);
            setEligiendo(null);
          }}
        />
      )}
    </section>
  );
}
