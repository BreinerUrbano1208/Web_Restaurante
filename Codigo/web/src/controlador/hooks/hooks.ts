import { useCallback, useEffect, useRef, useState } from 'react';
import { mensajeDe } from '../../modelo/api/client';
import { avisar } from '../../vista/componentes/comunes/Avisos';

// Carga datos y, si se indica `cadaMs`, los vuelve a pedir cada cierto tiempo
// (reemplaza las notificaciones push: cocina y caja ven los pedidos nuevos solos).
// Se pausa cuando la pestaña está oculta.
export function useDatos<T>(cargar: () => Promise<T>, cadaMs = 0, deps: unknown[] = []) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const fn = useRef(cargar);
  fn.current = cargar;

  const recargar = useCallback(async () => {
    try {
      const d = await fn.current();
      setDatos(d);
      setError(null);
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    setCargando(true);
    recargar();
    if (!cadaMs) return;

    const t = setInterval(() => {
      if (!document.hidden) recargar();
    }, cadaMs);

    const alVolver = () => {
      if (!document.hidden) recargar();
    };

    document.addEventListener('visibilitychange', alVolver);

    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', alVolver);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recargar, cadaMs, ...deps]);

  return { datos, setDatos, error, cargando, recargar };
}

// Ejecuta una acción mostrando "cargando" y el error, si lo hay.
export function useAccion() {
  const [ocupado, setOcupado] = useState(false);

  const ejecutar = useCallback(
    async <R>(fn: () => Promise<R>, alFallar?: (m: string) => void): Promise<R | undefined> => {
      setOcupado(true);

      try {
        return await fn();
      } catch (e) {
        (alFallar ?? ((m: string) => avisar(m, 'error')))(mensajeDe(e));
        return undefined;
      } finally {
        setOcupado(false);
      }
    },
    [],
  );
  return { ocupado, ejecutar };
}

// Sonido corto para avisar pedidos nuevos (cocina / caja).
export function pitido() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.15, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    o.start();
    o.stop(ctx.currentTime + 0.4);
  } catch {
    /* el navegador no permite audio sin interacción */
  }
}

// Avisa con sonido cuando aparecen ids nuevos en una lista.
export function useAvisoNuevos(ids: number[] | undefined) {
  const vistos = useRef<Set<number> | null>(null);

  useEffect(() => {
    if (!ids) return;
    if (vistos.current && ids.some((id) => !vistos.current!.has(id))) pitido();
    vistos.current = new Set(ids);
  }, [ids]);
}

// Reduce una imagen en el navegador antes de subirla (como ImageCompressor.kt).
export async function comprimirImagen(
  archivo: File,
  maxLado = 1280,
  calidad = 0.82,
): Promise<Blob> {
  const bmp = await createImageBitmap(archivo);
  const escala = Math.min(1, maxLado / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * escala);
  c.height = Math.round(bmp.height * escala);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);

  return new Promise((ok, mal) =>
    c.toBlob(
      (b) => (b ? ok(b) : mal(new Error('No se pudo procesar la imagen.'))),
      'image/jpeg',
      calidad,
    ),
  );
}
