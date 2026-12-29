import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import Icono, { type NombreIcono } from './Icono';
import { Hoja } from './ui';

// ---------- Avisos flotantes (toasts) ----------
// Se pueden lanzar desde cualquier parte con `avisar(...)`, incluso fuera de React.
type TipoAviso = 'ok' | 'error' | 'info';

interface Toast {
  id: number;
  texto: string;
  tipo: TipoAviso;
  saliendo?: boolean;
}

const oyentes = new Set<(t: Omit<Toast, 'id'>) => void>();

export function avisar(texto: string, tipo: TipoAviso = 'ok') {
  oyentes.forEach((f) => f({ texto, tipo }));
}

const ICONO: Record<TipoAviso, NombreIcono> = { ok: 'check', error: 'alerta', info: 'info' };

function Toasts() {
  const [lista, setLista] = useState<Toast[]>([]);
  const sig = useRef(1);

  useEffect(() => {
    const f = (t: Omit<Toast, 'id'>) => {
      const id = sig.current++;
      setLista((l) => [...l.slice(-2), { ...t, id }]);

      setTimeout(
        () => setLista((l) => l.map((x) => (x.id === id ? { ...x, saliendo: true } : x))),
        t.tipo === 'error' ? 5200 : 2800,
      );

      setTimeout(
        () => setLista((l) => l.filter((x) => x.id !== id)),
        t.tipo === 'error' ? 5500 : 3100,
      );
    };

    oyentes.add(f);

    return () => {
      oyentes.delete(f);
    };
  }, []);

  return (
    <div className="toasts" aria-live="polite">
      {lista.map((t) => (
        <div
          key={t.id}
          className={`toast toast-${t.tipo} ${t.saliendo ? 'sale' : ''}`}
          role={t.tipo === 'error' ? 'alert' : 'status'}
        >
          <span className="toast-ico">
            <Icono n={ICONO[t.tipo]} size={16} />
          </span>
          {t.texto}
        </div>
      ))}
    </div>
  );
}

// ---------- Confirmaciones (reemplazan window.confirm / prompt) ----------
interface PedirConfirmacion {
  titulo: string;
  texto?: ReactNode;
  boton?: string;
  peligro?: boolean;
  icono?: NombreIcono;
  /** Si se indica, pide un texto (ej. el motivo) y lo devuelve. */
  campo?: { label: string; placeholder?: string; requerido?: boolean; tipo?: 'text' | 'password' };
}

type Respuesta = string | true | false;
const ConfirmarCtx = createContext<((p: PedirConfirmacion) => Promise<Respuesta>) | null>(null);

export function useConfirmar() {
  const c = useContext(ConfirmarCtx);
  if (!c) throw new Error('useConfirmar fuera de AvisosProvider');
  return c;
}

export function AvisosProvider({ children }: { children: ReactNode }) {
  const [pedido, setPedido] = useState<
    (PedirConfirmacion & { resolver: (r: Respuesta) => void }) | null
  >(null);
  const [valor, setValor] = useState('');

  const confirmar = useCallback(
    (p: PedirConfirmacion) =>
      new Promise<Respuesta>((resolver) => {
        setValor('');
        setPedido({ ...p, resolver });
      }),
    [],
  );

  const responder = (r: Respuesta) => {
    pedido?.resolver(r);
    setPedido(null);
  };

  const falta = !!pedido?.campo?.requerido && !valor.trim();

  return (
    <ConfirmarCtx.Provider value={confirmar}>
      {children}
      <Toasts />
      {pedido && (
        <Hoja
          titulo={pedido.titulo}
          icono={pedido.icono ?? (pedido.peligro ? 'alerta' : 'info')}
          tono={pedido.peligro ? 'peligro' : 'marca'}
          cerrar={() => responder(false)}
          chica
          pie={
            <>
              <button className="btn btn-borde" onClick={() => responder(false)}>
                Volver
              </button>
              <button
                className={`btn ${pedido.peligro ? 'btn-peligro-fuerte' : 'btn-primario'}`}
                disabled={falta}
                autoFocus={!pedido.campo}
                onClick={() => responder(pedido.campo ? valor : true)}
              >
                {pedido.boton ?? 'Confirmar'}
              </button>
            </>
          }
        >
          {pedido.texto && (
            <div className="muted" style={{ fontSize: '.98rem' }}>
              {pedido.texto}
            </div>
          )}
          {pedido.campo && (
            <label className="campo" style={{ marginTop: 14 }}>
              <span className="campo-label">{pedido.campo.label}</span>
              <input
                autoFocus
                type={pedido.campo.tipo ?? 'text'}
                value={valor}
                placeholder={pedido.campo.placeholder}
                onChange={(e) => setValor(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !falta) responder(valor);
                }}
              />
            </label>
          )}
        </Hoja>
      )}
    </ConfirmarCtx.Provider>
  );
}
