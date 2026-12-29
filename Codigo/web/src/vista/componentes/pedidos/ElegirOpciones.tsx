import { useState } from 'react';
import type { Eleccion, GrupoOpciones, Personalizacion, Producto } from '../../../modelo/api/types';
import { dinero } from '../../../modelo/reglas/format';
import {
  extraDe,
  faltaElegir,
  gruposDe,
  MAX_NOTA,
  ordenar,
  quitablesDe,
  reglaDe,
  vacia,
} from '../../../modelo/reglas/personalizar';
import { avisar } from '../comunes/Avisos';
import Icono from '../comunes/Icono';
import { Hoja } from '../comunes/ui';

/** Elegir sabor, adiciones o quitar ingredientes (lo usa el mesero al cargar pedidos a una mesa). */
export default function ElegirOpciones({
  p,
  cerrar,
  listo,
}: {
  p: Producto;
  cerrar: () => void;
  listo: (extra: Personalizacion | null) => void;
}) {
  const [quitar, setQuitar] = useState<string[]>([]);
  const [elegidos, setElegidos] = useState<Eleccion[]>([]);
  const [nota, setNota] = useState('');
  const quitables = quitablesDe(p);
  const grupos = gruposDe(p);
  const eleccion = ordenar(p, { remove: quitar, choices: elegidos, note: nota });
  const pendiente = faltaElegir(p, eleccion);
  // El personal puede escribir una observación en vez de elegir (ej. un sabor que no está en la lista).
  const falta = eleccion.note ? null : pendiente;

  const tocar = (g: GrupoOpciones, nombre: string, precio: number) =>
    setElegidos((es) => {
      const delGrupo = es.filter((e) => e.group === g.name);

      if (delGrupo.some((e) => e.option === nombre))
        return es.filter((e) => !(e.group === g.name && e.option === nombre));

      const nueva = { group: g.name, option: nombre, price: precio };
      if (g.max === 1) return [...es.filter((e) => e.group !== g.name), nueva];

      if (delGrupo.length >= g.max) {
        avisar(`Máximo ${g.max} en ${g.name.toLowerCase()}`, 'info');
        return es;
      }

      return [...es, nueva];
    });

  return (
    <Hoja
      titulo={p.title}
      sub={dinero(p.price + extraDe(eleccion))}
      icono="editar"
      cerrar={cerrar}
      chica
      pie={
        <button
          className="btn btn-primario btn-grande"
          style={{ flex: 1 }}
          disabled={!!falta}
          onClick={() => listo(vacia(eleccion) ? null : eleccion)}
        >
          {falta ? (
            `${falta} o escribe una observación`
          ) : (
            <>
              <Icono n="mas" size={18} /> Agregar
            </>
          )}
        </button>
      }
    >
      {grupos.map((g) => (
        <section key={g.name} className="grupo-opc" style={{ marginTop: 0 }}>
          <div className="grupo-cabeza">
            <h3>{g.name}</h3>
            <span className={`regla ${g.min > 0 && falta ? 'pendiente' : ''}`}>{reglaDe(g)}</span>
          </div>
          <div
            className="grupo-lista"
            role={g.max === 1 ? 'radiogroup' : 'group'}
            aria-label={g.name}
          >
            {g.options.map((o) => {
              const sel = elegidos.some((e) => e.group === g.name && e.option === o.name);

              return (
                <button
                  key={o.name}
                  type="button"
                  role={g.max === 1 ? 'radio' : 'checkbox'}
                  aria-checked={sel}
                  className={`opc ${sel ? 'sel' : ''} ${g.max === 1 ? 'redonda' : ''}`}
                  onClick={() => tocar(g, o.name, o.price)}
                >
                  <span className="opc-marca" aria-hidden>
                    {sel && <Icono n="check" size={13} />}
                  </span>
                  <span className="opc-nombre">{o.name}</span>
                  {o.price > 0 && <small>+{dinero(o.price)}</small>}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {quitables.length > 0 && (
        <section className="grupo-opc">
          <div className="grupo-cabeza">
            <h3>Quitar</h3>
            <span className="regla">Toca lo que no quiere</span>
          </div>
          <div className="ingredientes">
            {quitables.map((x) => {
              const fuera = quitar.includes(x);

              return (
                <button
                  key={x}
                  type="button"
                  className={`ing-quitable ${fuera ? 'fuera' : ''}`}
                  aria-pressed={fuera}
                  onClick={() => setQuitar((q) => (fuera ? q.filter((y) => y !== x) : [...q, x]))}
                >
                  <Icono n={fuera ? 'mas' : 'cerrar'} size={12} />{' '}
                  {fuera ? `Sin ${x.toLowerCase()}` : x}
                </button>
              );
            })}
          </div>
        </section>
      )}
      <section className="grupo-opc observaciones">
        <div className="grupo-cabeza">
          <h3>
            <label htmlFor={`obs-mesa-${p.id}`}>Observación</label>
          </h3>
          <span className="regla">Si desea</span>
        </div>
        <textarea
          id={`obs-mesa-${p.id}`}
          value={nota}
          maxLength={MAX_NOTA}
          rows={2}
          onChange={(e) => setNota(e.target.value)}
          placeholder="Ej: mitad BBQ, la salsa aparte…"
        />
        {eleccion.note && pendiente && (
          <small className="muted obs-cuenta">
            Va sin elegir opción: cocina verá tu observación.
          </small>
        )}
      </section>
    </Hoja>
  );
}
