import { useState } from 'react';
import { pedidos } from '../api/endpoints';
import type { Pedido } from '../api/types';
import { dondeEs, numPedido } from '../lib/format';
import { useAccion } from '../lib/hooks';
import { MAX_NOTA } from '../lib/personalizar';
import { avisar } from './Avisos';
import Frases from './Frases';
import Icono from './Icono';
import { Aviso, Hoja } from './ui';

/** Las observaciones se pueden poner o corregir mientras el pedido siga en cocina o en la plancha. */
export const admiteObservaciones = (p: Pedido) => p.status === 'RECIBIDO' || p.status === 'EN_PREPARACION';

const claveItem = (id: number, i: number) => `${id}-${i}`;

/** Ventana para agregar o corregir observaciones de un pedido ya enviado (o de todos los de una mesa). */
export default function Observaciones({ ps, cerrar, listo }: { ps: Pedido[]; cerrar: () => void; listo: (nuevos: Pedido[]) => void }) {
  // Se queda con el pedido como estaba al abrir: la lista se actualiza sola y no debe borrar lo que se escribe.
  const [base] = useState(() => ps.filter(admiteObservaciones));
  const [notas, setNotas] = useState<Record<string, string>>(() => Object.fromEntries(base.flatMap((p) => [
    [String(p.id), p.note ?? ''], ...p.items.map((it, i) => [claveItem(p.id, i), it.custom?.note ?? '']),
  ])));
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();
  const poner = (k: string, v: string) => setNotas((n) => ({ ...n, [k]: v }));

  const cambios = base.map((p) => {
    const note = notas[p.id].trim() !== (p.note ?? '') ? notas[p.id].trim() : undefined;
    const items = p.items.flatMap((it, i) => {
      const v = notas[claveItem(p.id, i)].trim();
      return it.lineId && v !== (it.custom?.note ?? '') ? [{ lineId: it.lineId, note: v }] : [];
    });
    return { id: p.id, note, items };
  }).filter((c) => c.note !== undefined || c.items.length);

  const guardar = () => ejecutar(async () => {
    setError(null);
    const nuevos: Pedido[] = [];
    try {
      for (const c of cambios) nuevos.push(await pedidos.observaciones(c.id, { ...(c.note !== undefined ? { note: c.note } : {}), ...(c.items.length ? { items: c.items } : {}) }));
    } catch (e) {
      if (nuevos.length) listo(nuevos);
      throw e;
    }
    avisar('Observaciones guardadas. Cocina ya las ve');
    listo(nuevos);
    cerrar();
  }, setError);

  return (
    <Hoja titulo="Observaciones" icono="nota" cerrar={cerrar} sub={`${dondeEs(base[0] ?? ps[0])} · ${base.map((p) => numPedido(p.id)).join(' + ')}`}
      pie={<button className="btn btn-primario btn-grande" disabled={ocupado || !cambios.length} onClick={guardar}><Icono n="check" size={18} /> Guardar observaciones</button>}>
      <div className="form">
        {!base.length && <Aviso>Este pedido ya salió de cocina: ya no se le pueden cambiar las observaciones.</Aviso>}
        {base.map((p) => (
          <section key={p.id} className="obs-pedido">
            {base.length > 1 && <h3>Pedido {numPedido(p.id)}</h3>}
            {p.items.map((it, i) => (
              <label key={i} className="campo">
                <span className="campo-label">{it.quantity}× {it.name}</span>
                <Frases c={it.custom ? { ...it.custom, note: undefined } : null} />
                <input value={notas[claveItem(p.id, i)]} maxLength={MAX_NOTA} placeholder="Sin cebolla, bien asado…" onChange={(e) => poner(claveItem(p.id, i), e.target.value)} />
              </label>
            ))}
            <label className="campo">
              <span className="campo-label">Nota para todo el pedido</span>
              <textarea value={notas[p.id]} maxLength={300} rows={2} placeholder="Empacar aparte, tocar el timbre…" onChange={(e) => poner(String(p.id), e.target.value)} />
            </label>
          </section>
        ))}
        {error && <Aviso>{error}</Aviso>}
      </div>
    </Hoja>
  );
}
