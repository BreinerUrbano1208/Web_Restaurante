import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import Icono, { type NombreIcono } from './Icono';

// Botón deslizante: para acciones que no se deben hacer por un toque accidental
// (liberar o cobrar una mesa, marcar un pedido listo en cocina).
// Se arrastra la bolita hasta el final; si se suelta antes, vuelve sola.
// Con teclado: se enfoca la bolita y se confirma con Enter (pulsar una tecla ya es deliberado).
export default function Deslizar({
  texto,
  alConfirmar,
  disabled = false,
  icono = 'flecha',
  tono = 'neon',
  className = '',
}: {
  texto: string;
  alConfirmar: () => void;
  disabled?: boolean;
  icono?: NombreIcono;
  tono?: 'neon' | 'ok';
  className?: string;
}) {
  const riel = useRef<HTMLDivElement>(null);
  const inicio = useRef<{ x: number; desde: number } | null>(null);
  const [x, setXEstado] = useState(0);
  // La posición también en una ref: al soltar se lee la última, aunque React no haya pintado aún.
  const xRef = useRef(0);

  const setX = (v: number) => {
    xRef.current = v;
    setXEstado(v);
  };

  const [arrastrando, setArrastrando] = useState(false);
  const [hecho, setHecho] = useState(false);

  const maximo = () => {
    const r = riel.current;
    if (!r) return 0;
    const bolita = r.querySelector<HTMLElement>('.desliza-bolita');
    return Math.max(0, r.clientWidth - (bolita?.offsetWidth ?? 48) - 8);
  };

  // Después de confirmar vuelve a su sitio, por si la acción falla o se necesita otra vez.
  useEffect(() => {
    if (!hecho) return;

    const t = setTimeout(() => {
      setHecho(false);
      setX(0);
    }, 1400);
    return () => clearTimeout(t);
  }, [hecho]);

  const confirmar = () => {
    setX(maximo());
    setHecho(true);
    alConfirmar();
  };

  const bajar = (e: PointerEvent<HTMLButtonElement>) => {
    if (disabled || hecho) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    inicio.current = { x: e.clientX, desde: xRef.current };
    setArrastrando(true);
  };

  const mover = (e: PointerEvent<HTMLButtonElement>) => {
    if (!inicio.current) return;
    setX(Math.min(maximo(), Math.max(0, inicio.current.desde + e.clientX - inicio.current.x)));
  };

  const soltar = () => {
    if (!inicio.current) return;
    inicio.current = null;
    setArrastrando(false);

    if (xRef.current >= maximo() * 0.88) confirmar();
    else setX(0);
  };

  const tecla = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled || hecho) return;

    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      confirmar();
    }
  };

  const avance = maximo() ? x / maximo() : 0;

  return (
    <div
      ref={riel}
      className={`desliza tono-${tono} ${disabled ? 'apagado' : ''} ${arrastrando ? 'arrastrando' : ''} ${hecho ? 'hecho' : ''} ${className}`}
    >
      <span className="desliza-relleno" style={{ width: `calc(${x}px + 52px)` }} aria-hidden />
      <span className="desliza-texto" style={{ opacity: Math.max(0, 1 - avance * 1.6) }}>
        {texto}
      </span>
      <button
        type="button"
        className="desliza-bolita"
        disabled={disabled}
        style={{ transform: `translateX(${x}px)` }}
        aria-label={`${texto}. Desliza hasta el final o pulsa Enter`}
        onPointerDown={bajar}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        onKeyDown={tecla}
        onClick={(e) => e.preventDefault()}
      >
        <Icono n={hecho ? 'check' : icono} size={22} />
      </button>
    </div>
  );
}
