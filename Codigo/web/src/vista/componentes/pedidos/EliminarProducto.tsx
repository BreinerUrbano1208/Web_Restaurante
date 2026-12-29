import { useState } from 'react';
import { pedidos } from '../../../modelo/api/endpoints';
import type { Pedido } from '../../../modelo/api/types';
import { dinero, dondeEs, numPedido } from '../../../modelo/reglas/format';
import { useAccion } from '../../../controlador/hooks/hooks';
import { juntarItems, type ItemJunto } from '../../../modelo/reglas/juntarItems';
import { avisar } from '../comunes/Avisos';
import Frases from './Frases';
import Icono from '../comunes/Icono';
import { Aviso, Contador, Hoja } from '../comunes/ui';

/** Se puede quitar un producto mientras el pedido siga en cocina o en la plancha y no esté pagado. */
export const admiteEliminar = (p: Pedido) =>
  (p.status === 'RECIBIDO' || p.status === 'EN_PREPARACION') && !p.paid;

/** Decide de qué pedido sale cada unidad: primero de los que no quedan vacíos y, entre esos, del más nuevo. */
function repartir(base: Pedido[], grupos: ItemJunto[], quitar: Record<string, number>) {
  const quedan = new Map(base.map((p) => [p.id, p.items.reduce((s, it) => s + it.quantity, 0)]));
  const salen = new Map<number, Map<number, number>>();

  for (const g of grupos) {
    for (let falta = quitar[g.clave] ?? 0; falta > 0; falta--) {
      const con = g.partes.filter(
        (x) => x.it.lineId && (salen.get(x.p.id)?.get(x.it.lineId) ?? 0) < x.it.quantity,
      );

      const parte = con.sort(
        (a, b) =>
          Number(quedan.get(b.p.id)! > 1) - Number(quedan.get(a.p.id)! > 1) || b.p.id - a.p.id,
      )[0];
      if (!parte) break;
      const m = salen.get(parte.p.id) ?? new Map<number, number>();
      m.set(parte.it.lineId!, (m.get(parte.it.lineId!) ?? 0) + 1);
      salen.set(parte.p.id, m);
      quedan.set(parte.p.id, quedan.get(parte.p.id)! - 1);
    }
  }

  return [...salen].map(([id, m]) => ({
    id,
    items: [...m].map(([lineId, quantity]) => ({ lineId, quantity })),
  }));
}

/** Ventana para quitar productos de un pedido ya enviado (o de todos los de una mesa). */
export default function EliminarProducto({
  ps,
  cerrar,
  listo,
}: {
  ps: Pedido[];
  cerrar: () => void;
  listo: (nuevos: Pedido[]) => void;
}) {
  // Se queda con el pedido como estaba al abrir; si cambió mientras tanto, el servidor avisa.
  const [base] = useState(() => ps.filter(admiteEliminar));
  // Los productos iguales de la mesa salen juntos, aunque los hayan pedido en momentos distintos.
  const [grupos] = useState(() => juntarItems(base));

  // Lo que ya salió de cocina o está pagado también se ve, pero no se puede quitar.
  const [fijos] = useState(() =>
    juntarItems(
      ps.filter((p) => !admiteEliminar(p)),
      (p) => (p.paid ? 'Ya está pagado' : 'Ya salió de cocina'),
    ),
  );
  const [confirmar, setConfirmar] = useState(false);
  const [quitar, setQuitar] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();

  const poner = (linea: string, n: number) => {
    setError(null);
    setConfirmar(false);

    setQuitar((q) => {
      const r = { ...q };

      if (n > 0) r[linea] = n;
      else delete r[linea];

      return r;
    });
  };

  const cambios = repartir(base, grupos, quitar);
  // En una mesa con más pedidos, el que quede sin productos se cancela solo. Lo que no se puede es dejar todo vacío.
  const vacio = base.length === ps.length && grupos.every((g) => quitar[g.clave] === g.it.quantity);
  const cuantos = Object.values(quitar).reduce((s, n) => s + n, 0);
  const antes = base.reduce((s, p) => s + p.total, 0);
  const menos = grupos.reduce((s, g) => s + g.it.price * (quitar[g.clave] ?? 0), 0);

  const lista = grupos
    .filter((g) => quitar[g.clave])
    .map((g) => `${quitar[g.clave]}× ${g.it.name}`)
    .join(', ');

  const eliminar = () =>
    ejecutar(
      async () => {
        setError(null);
        const nuevos: Pedido[] = [];

        try {
          for (const c of cambios) nuevos.push(await pedidos.quitarProductos(c.id, c.items));
        } catch (e) {
          // Si alcanzó a cambiar alguno, se cierra para no quitarlo dos veces.
          if (nuevos.length) {
            listo(nuevos);
            cerrar();
            avisar(e instanceof Error ? e.message : 'No se pudo quitar todo.', 'error');
            return;
          }

          throw e;
        }

        avisar(`${cuantos === 1 ? 'Producto eliminado' : 'Productos eliminados'}. Cocina ya lo ve`);
        listo(nuevos);
        cerrar();
      },
      (m) => {
        setError(m);
        setConfirmar(false);
      },
    );

  return (
    <Hoja
      titulo="Eliminar producto"
      icono="basura"
      tono="peligro"
      cerrar={cerrar}
      sub={`${dondeEs(base[0] ?? ps[0])} · ${ps.map((p) => numPedido(p.id)).join(' + ')}`}
      pie={
        confirmar ? (
          <div className="elim-confirmar" role="alertdialog" aria-label="Confirmar">
            <p>
              ¿Seguro que quieres eliminar <b>{lista}</b>?
            </p>
            <button
              className="btn btn-borde btn-grande"
              disabled={ocupado}
              onClick={() => setConfirmar(false)}
            >
              Cancelar
            </button>
            <button
              className="btn btn-peligro-fuerte btn-grande"
              disabled={ocupado}
              onClick={eliminar}
            >
              <Icono n="check" size={18} /> Sí, eliminar
            </button>
          </div>
        ) : (
          <button
            className="btn btn-peligro-fuerte btn-grande"
            disabled={!cuantos || vacio}
            onClick={() => setConfirmar(true)}
          >
            <Icono n="basura" size={18} />{' '}
            {cuantos
              ? `Eliminar ${cuantos} ${cuantos === 1 ? 'producto' : 'productos'}`
              : 'Elige qué eliminar'}
          </button>
        )
      }
    >
      <div className="form">
        {!base.length && (
          <Aviso>
            Este pedido ya salió de cocina o ya está pagado: no se le pueden quitar productos.
          </Aviso>
        )}
        <section className="elim-pedido">
          {grupos.map(({ clave, it }) => {
            const n = quitar[clave] ?? 0;

            return (
              <div key={clave} className={`elim-linea ${n ? 'marcada' : ''}`}>
                <div className="elim-info">
                  <strong className={n === it.quantity ? 'tachado' : ''}>
                    {it.quantity}× {it.name}
                  </strong>
                  <Frases c={it.custom} />
                  <span className="muted chico">{dinero(it.price * it.quantity)}</span>
                </div>
                <button
                  type="button"
                  className={`btn btn-chico ${n ? 'btn-suave' : 'btn-borde'}`}
                  aria-pressed={n > 0}
                  aria-label={`${n ? 'Dejar' : 'Quitar'} ${it.name}`}
                  onClick={() => poner(clave, n ? 0 : 1)}
                >
                  {n ? 'Dejar' : 'Quitar'}
                </button>
                {n > 0 && it.quantity > 1 && (
                  <div className="elim-cuantos">
                    <span>¿Cuántas quitas?</span>
                    <Contador
                      valor={n}
                      min={1}
                      cambiar={(v) => poner(clave, Math.min(it.quantity, v))}
                    />
                  </div>
                )}
              </div>
            );
          })}
          {fijos.map(({ clave, it }) => (
            <div key={clave} className="elim-linea fija">
              <div className="elim-info">
                <strong>
                  {it.quantity}× {it.name}
                </strong>
                <Frases c={it.custom} />
                <span className="muted chico">{dinero(it.price * it.quantity)}</span>
              </div>
              <span className="chico">{clave.split('~').pop()}</span>
            </div>
          ))}
        </section>
        {vacio ? (
          <Aviso>
            No quedaría nada en el pedido. Si el cliente ya no quiere nada, caja o el administrador
            lo cancelan desde Pedidos.
          </Aviso>
        ) : (
          cuantos > 0 && (
            <div className="linea elim-total">
              <span>Queda en</span>
              <span>
                <s className="muted">{dinero(antes)}</s> <strong>{dinero(antes - menos)}</strong>
              </span>
            </div>
          )
        )}
        {error && <Aviso>{error}</Aviso>}
      </div>
    </Hoja>
  );
}
