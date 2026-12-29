import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';

// Lo que se va armando para una mesa y todavía no se manda a cocina.
// Se guarda en este equipo, una lista por mesa, para que no se pierda al ir a otro apartado
// (Pedidos, Cocina…) o al recargar la página. Se borra al enviarlo a cocina, al quitarlo todo o al cobrar.
// Si nadie lo vuelve a tocar en 12 horas, se descarta (era de otra jornada).

const VENCE = 12 * 60 * 60 * 1000;
const EVENTO = 'restapp:borrador-mesa';
const claveDe = (mesa: number) => `restapp.mesa.${mesa}.porEnviar`;

function leer<T>(mesa: number | null): T[] {
  if (mesa == null) return [];

  try {
    const g = JSON.parse(localStorage.getItem(claveDe(mesa)) ?? 'null') as {
      en: number;
      lineas: T[];
    } | null;
    if (!g || !Array.isArray(g.lineas) || Date.now() - g.en > VENCE) return [];
    return g.lineas;
  } catch {
    return [];
  }
}

function guardar<T>(mesa: number, lineas: T[]) {
  try {
    if (lineas.length)
      localStorage.setItem(claveDe(mesa), JSON.stringify({ en: Date.now(), lineas }));
    else localStorage.removeItem(claveDe(mesa));
  } catch {
    /* sin espacio o almacenamiento bloqueado: se sigue sin guardar */
  }

  // Avisa a las otras partes de la pantalla que muestran la misma mesa (la cuenta y la ventana del celular).
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: mesa }));
}

/** Al cambiar de mesa, lo que faltaba por enviar a cocina se va con ella (y se suma a lo que ya hubiera en la otra). */
export function moverBorrador(de: number, a: number) {
  const lineas = leer<unknown>(de);
  if (!lineas.length) return;
  guardar(a, [...leer<unknown>(a), ...lineas]);
  guardar(de, []);
}

/**
 * Como useState, pero lo que lleva cada mesa queda guardado en el equipo.
 * Con mesa null (pedidos para llevar o domicilio) funciona como un useState normal.
 */
export function useBorradorMesa<T>(mesa: number | null): [T[], (v: SetStateAction<T[]>) => void] {
  const [estado, setEstado] = useState(() => ({ mesa, lineas: leer<T>(mesa) }));
  // Si se pasa de una mesa a otra sin salir de la pantalla, se muestra lo de la nueva mesa.
  const actual = estado.mesa === mesa ? estado : { mesa, lineas: leer<T>(mesa) };
  const ref = useRef(actual);
  ref.current = actual;

  useEffect(() => {
    if (estado.mesa !== mesa) setEstado({ mesa, lineas: leer<T>(mesa) });
    if (mesa == null) return;

    const recargar = (e: Event) => {
      if (e instanceof CustomEvent ? e.detail !== mesa : (e as StorageEvent).key !== claveDe(mesa))
        return;

      setEstado({ mesa, lineas: leer<T>(mesa) });
    };

    window.addEventListener(EVENTO, recargar);
    window.addEventListener('storage', recargar); // otra pestaña del mismo equipo

    return () => {
      window.removeEventListener(EVENTO, recargar);
      window.removeEventListener('storage', recargar);
    };
  }, [mesa, estado.mesa]);

  // Se guarda en el momento (no dentro del render), así queda guardado aunque la ventana se cierre enseguida.
  const setLineas = useCallback(
    (v: SetStateAction<T[]>) => {
      const base = ref.current.mesa === mesa ? ref.current.lineas : leer<T>(mesa);
      const lineas = typeof v === 'function' ? (v as (x: T[]) => T[])(base) : v;
      ref.current = { mesa, lineas };
      setEstado({ mesa, lineas });
      if (mesa != null) guardar(mesa, lineas);
    },
    [mesa],
  );

  return [actual.lineas, setLineas];
}
