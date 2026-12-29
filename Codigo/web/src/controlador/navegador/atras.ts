import { useEffect, useRef } from 'react';

// Botón "atrás" del celular (o del navegador) con ventanas abiertas.
// Cada ventana que se abre agrega una entrada al historial (misma dirección): así "atrás" la cierra
// en vez de sacar al usuario de la página. Si se cierra con la X, se quita esa entrada.

/** Se dispara cuando el usuario se mueve en el historial (no cuando se quita la entrada de una ventana cerrada). */
export const EVENTO_HISTORIAL = 'historial-usuario';

interface Capa {
  id: number;
  cerrar: () => void;
}

const pila: Capa[] = [];
let siguiente = 0;
let ignorar = 0;
let esperando: (() => void)[] = [];

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignorar > 0) {
      ignorar--;

      if (!ignorar) {
        const fs = esperando;
        esperando = [];
        fs.forEach((x) => x());
      }

      return;
    }

    // Se cierran las ventanas cuya entrada ya no está (normalmente solo la de encima).
    const actual = (history.state as { capa?: number } | null)?.capa ?? 0;
    while (pila.length && pila[pila.length - 1].id > actual) pila.pop()!.cerrar();
    // Aviso para las pantallas que guardan pasos en el historial (solo cuando el usuario de verdad fue atrás/adelante).
    window.dispatchEvent(new Event(EVENTO_HISTORIAL));
  });
}

function abrirCapa(cerrar: () => void) {
  const id = ++siguiente;
  history.pushState({ ...sinCapa(), capa: id }, '');
  pila.push({ id, cerrar });

  return () => {
    const i = pila.findIndex((c) => c.id === id);
    if (i < 0) return; // ya la cerró el botón atrás
    pila.splice(i, 1);

    // Se cerró con la X, Escape o tocando afuera: se quita su entrada para que "atrás" no quede "gastado".
    if ((history.state as { capa?: number } | null)?.capa === id) {
      ignorar++;
      history.back();
    }
  };
}

/**
 * Mientras el componente está abierto, el botón atrás lo cierra llamando a `cerrar`.
 * Devuelve una función para quitar ya su entrada del historial (útil justo antes de ir a otra página).
 */
export function useCerrarConAtras(cerrar: () => void) {
  const fn = useRef(cerrar);
  fn.current = cerrar;
  const quitar = useRef<(() => void) | null>(null);

  useEffect(() => {
    // El retraso evita registrar dos veces la ventana en desarrollo (React monta, desmonta y vuelve a montar).
    const t = setTimeout(() => {
      quitar.current = abrirCapa(() => fn.current());
    }, 0);

    return () => {
      clearTimeout(t);
      quitar.current?.();
      quitar.current = null;
    };
  }, []);

  return () => {
    quitar.current?.();
    quitar.current = null;
  };
}

/** El estado actual del historial sin la marca de ventana (para que un paso nuevo no "herede" una ventana). */
export function sinCapa(): Record<string, unknown> {
  const { capa: _c, ...resto } = (history.state ?? {}) as Record<string, unknown>;
  void _c;
  return resto;
}

/**
 * Agrega una entrada al historial cuando ya terminó de cerrarse cualquier ventana
 * (si justo se cerró una, primero se quita su entrada y después se agrega esta).
 */
export function empujarHistorial(estado: Record<string, unknown>) {
  setTimeout(() => {
    const hacer = () => history.pushState({ ...sinCapa(), ...estado }, '');

    if (ignorar > 0) esperando.push(hacer);
    else hacer();
  }, 0);
}

/** Hace algo (normalmente cambiar de página) después de que una ventana recién cerrada quitó su entrada del historial. */
export function despuesDeCerrar(fn: () => void) {
  setTimeout(() => {
    if (ignorar > 0) esperando.push(fn);
    else fn();
  }, 0);
}
