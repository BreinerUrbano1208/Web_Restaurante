import { useCallback, useRef } from 'react';

/**
 * Para filas que se deslizan de lado (secciones, categorías):
 * - con el mouse, la rueda (arriba/abajo) también las mueve de lado, así se alcanza lo que no cabe;
 * - marca la clase "al-final" cuando ya no hay más a la derecha (para quitar la sombra del borde).
 * Se usa como ref: <nav ref={useDeslizarLado()}>.
 */
export function useDeslizarLado<T extends HTMLElement>() {
  const limpiar = useRef<(() => void) | null>(null);

  return useCallback((el: T | null) => {
    limpiar.current?.();
    limpiar.current = null;
    if (!el) return;

    const marcar = () =>
      el.classList.toggle('al-final', el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);

    const rueda = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 2 || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      const antes = el.scrollLeft;
      el.scrollLeft += e.deltaY;
      // Solo se "come" la rueda si de verdad se movió; en los bordes la página sigue bajando normal.
      if (el.scrollLeft !== antes) e.preventDefault();
    };

    const obs = new ResizeObserver(marcar);
    obs.observe(el);
    el.addEventListener('scroll', marcar, { passive: true });
    el.addEventListener('wheel', rueda, { passive: false });
    marcar();

    limpiar.current = () => {
      obs.disconnect();
      el.removeEventListener('scroll', marcar);
      el.removeEventListener('wheel', rueda);
    };
  }, []);
}
