import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { bloquearScroll } from '../../../controlador/navegador/bloqueoScroll';
import Icono from './Icono';

/** En el celular el menú sube desde abajo (igual que las ventanas); en pantallas más anchas sale junto al botón. */
const CELULAR = '(max-width: 640px)';
const MARGEN = 10;

/**
 * Menú de tres puntos con las acciones de un pedido o de una mesa.
 * Se dibuja encima de toda la página, así ninguna tarjeta ni lista con scroll lo recorta,
 * y se acomoda solo: abre hacia donde haya espacio y, si no cabe completo, se desliza por dentro.
 */
export default function MenuMas({
  titulo = 'Opciones',
  children,
}: {
  titulo?: string;
  children: (cerrar: () => void) => ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const cerrar = useCallback(() => setAbierto(false), []);

  return (
    <div className="menu-mas">
      <button
        ref={boton}
        type="button"
        className="btn btn-borde btn-icono"
        onClick={() => setAbierto((a) => !a)}
        aria-label="Más opciones"
        aria-haspopup="menu"
        aria-expanded={abierto}
      >
        <Icono n="puntos" />
      </button>
      {abierto && (
        <Lista titulo={titulo} boton={boton.current} cerrar={cerrar}>
          {children(cerrar)}
        </Lista>
      )}
    </div>
  );
}

function Lista({
  titulo,
  boton,
  cerrar,
  children,
}: {
  titulo: string;
  boton: HTMLButtonElement | null;
  cerrar: () => void;
  children: ReactNode;
}) {
  const lista = useRef<HTMLDivElement>(null);
  const [celular, setCelular] = useState(() => window.matchMedia(CELULAR).matches);

  // Si giran el celular o cambian el tamaño de la ventana, pasa de una forma a la otra.
  useEffect(() => {
    const m = window.matchMedia(CELULAR);
    const f = () => setCelular(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);

  useEffect(() => (celular ? bloquearScroll() : undefined), [celular]);

  useLayoutEffect(() => {
    const el = lista.current;
    if (!el || !boton) return;

    if (celular) {
      el.removeAttribute('style');
      return;
    }

    const ubicar = () => {
      const b = boton.getBoundingClientRect();

      const alto = window.innerHeight,
        ancho = document.documentElement.clientWidth;

      // El botón ya no se ve (deslizaron la página): el menú se cierra en vez de quedar flotando.
      if (b.bottom < 0 || b.top > alto) {
        cerrar();
        return;
      }

      el.style.maxHeight = 'none';
      const mide = el.scrollHeight + 2;

      const abajo = alto - b.bottom - 6 - MARGEN,
        arriba = b.top - 6 - MARGEN;
      const haciaArriba = mide > abajo && arriba > abajo;
      // Si no cabe a ningún lado (celular acostado) usa todo el alto, aunque tape el botón.
      const h = Math.min(mide, alto - 2 * MARGEN);
      el.style.maxHeight = `${h}px`;
      el.style.top = `${Math.max(MARGEN, Math.min(haciaArriba ? b.top - 6 - h : b.bottom + 6, alto - h - MARGEN))}px`;
      el.style.left = `${Math.max(MARGEN, Math.min(b.right - el.offsetWidth, ancho - el.offsetWidth - MARGEN))}px`;
      el.style.transformOrigin = haciaArriba ? '100% 100%' : '100% 0';
    };

    ubicar();
    window.addEventListener('resize', ubicar);
    document.addEventListener('scroll', ubicar, true);

    return () => {
      window.removeEventListener('resize', ubicar);
      document.removeEventListener('scroll', ubicar, true);
    };
  }, [boton, celular, cerrar]);

  useEffect(() => {
    lista.current?.focus({ preventScroll: true });
  }, []);

  const teclas = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      cerrar();
      boton?.focus();
      return;
    }

    const paso = { ArrowDown: 1, ArrowUp: -1, Home: 0, End: 0 }[e.key];
    if (paso === undefined) return;
    e.preventDefault();

    const ops = [
      ...(lista.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a') ?? []),
    ];
    const i = ops.indexOf(document.activeElement as HTMLElement);

    const j =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? ops.length - 1
          : i < 0
            ? paso > 0
              ? 0
              : ops.length - 1
            : (i + paso + ops.length) % ops.length;
    ops[j]?.focus();
  };

  return createPortal(
    // Tocar afuera solo cierra el menú: no activa lo que haya debajo.
    <div
      className={`menu-op-fondo ${celular ? 'celular' : ''}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) cerrar();
      }}
    >
      <div
        ref={lista}
        className="menu-op"
        role="menu"
        aria-label={titulo}
        tabIndex={-1}
        onKeyDown={teclas}
      >
        {celular && (
          <div className="menu-op-cabeza">
            <strong>{titulo}</strong>
            <button type="button" className="menu-op-cerrar" onClick={cerrar} aria-label="Cerrar">
              <Icono n="cerrar" size={20} />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}
