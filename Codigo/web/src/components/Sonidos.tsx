import { useEffect, useRef, useState } from 'react';
import { pedidos } from '../api/endpoints';
import type { Novedad, Rol } from '../api/types';
import Icono from './Icono';

// Audios del restaurante (public/sonidos). Suenan con la web abierta, en cualquier pantalla del personal.
const AUDIOS = ['cancelado', 'cocina', 'domicilio', 'nuevo-pedido', 'listo'] as const;
type Audio = (typeof AUDIOS)[number];
const CADA_MS = 5000;

// Vibración de cada aviso (ms: vibra, pausa, vibra…), para reconocerlo sin mirar. Solo Android: iPhone no deja vibrar a las webs.
const DOS_CORTAS = [200, 120, 200];
const VIBRACION: Record<Audio, number[]> = {
  cancelado: [900], cocina: DOS_CORTAS, domicilio: DOS_CORTAS, 'nuevo-pedido': DOS_CORTAS, listo: [200, 120, 200, 120, 200],
};
const vibrar = (lista: Audio[]) => {
  if (!lista.length || !('vibrate' in navigator)) return;
  navigator.vibrate(lista.flatMap((a, i) => (i ? [600, ...VIBRACION[a]] : VIBRACION[a])));
};

/** Qué debe oír cada rol al comparar lo que había antes con lo que hay ahora. */
function queSuena(rol: Rol, antes: Map<number, Novedad>, ahora: Novedad[]): Audio[] {
  const suenan = new Set<Audio>();
  for (const p of ahora) {
    const previo = antes.get(p.id);
    if (p.status === 'CANCELADO') {
      if (previo?.status !== 'CANCELADO') suenan.add('cancelado');
      continue;
    }
    if (!previo) {
      if (rol === 'cocina') suenan.add('cocina');
      // Lo que toma el mismo cajero no le suena a él.
      if (rol === 'cajero' && p.takenByRole !== 'cajero') suenan.add(p.type === 'domicilio' ? 'domicilio' : 'nuevo-pedido');
    }
    if (p.status === 'LISTO' && p.type === 'mesa' && previo?.status !== 'LISTO' && (rol === 'mesero' || rol === 'cajero')) suenan.add('listo');
  }
  return AUDIOS.filter((a) => suenan.has(a));
}

/** Vigila los pedidos y pone el audio y la vibración que le tocan a este rol. */
export default function Sonidos({ rol }: { rol: Rol }) {
  const [bloqueado, setBloqueado] = useState(false);
  const contexto = useRef<AudioContext | null>(null);
  // En una referencia: al cambiar de pantalla el administrador cambia de avisos sin volver a empezar.
  const actual = useRef(rol);
  useEffect(() => { actual.current = rol; }, [rol]);

  useEffect(() => {
    if (typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext();
    contexto.current = ctx;
    let vivo = true;
    const buffers = new Map<Audio, Promise<AudioBuffer>>();
    const cargar = (a: Audio) => {
      let b = buffers.get(a);
      if (!b) {
        b = fetch(`/sonidos/${a}.mp3`).then((r) => { if (!r.ok) throw new Error(a); return r.arrayBuffer(); }).then((x) => ctx.decodeAudioData(x));
        b.catch(() => buffers.delete(a)); // se reintenta la próxima vez
        buffers.set(a, b);
      }
      return b;
    };
    AUDIOS.forEach((a) => { cargar(a).catch(() => {}); });

    // Si coinciden varios, suenan uno detrás de otro.
    let libre = 0;
    const tocar = async (lista: Audio[]) => {
      for (const a of lista) {
        try {
          const buffer = await cargar(a);
          if (!vivo || ctx.state !== 'running') return;
          const f = ctx.createBufferSource();
          f.buffer = buffer;
          f.connect(ctx.destination);
          const inicio = Math.max(ctx.currentTime, libre);
          f.start(inicio);
          libre = inicio + buffer.duration + 0.25;
        } catch { /* sin este audio se sigue con el resto */ }
      }
    };

    // El navegador no deja sonar nada hasta que la persona toca la página una vez.
    const estado = () => { if (vivo) setBloqueado(ctx.state !== 'running'); };
    const activar = () => { if (ctx.state !== 'running') ctx.resume().then(estado).catch(() => {}); };
    ctx.addEventListener('statechange', estado);
    document.addEventListener('pointerdown', activar);
    document.addEventListener('keydown', activar);
    const t0 = setTimeout(estado, 600);

    let antes: Map<number, Novedad> | null = null;
    let pidiendo = false;
    const revisar = async () => {
      if (pidiendo) return;
      pidiendo = true;
      try {
        const ahora = await pedidos.novedades();
        if (!vivo) return;
        if (antes) {
          const avisos = queSuena(actual.current, antes, ahora);
          vibrar(avisos);
          tocar(avisos);
        }
        antes = new Map(ahora.map((p) => [p.id, p]));
      } catch { /* sin conexión: se compara cuando vuelva */ } finally { pidiendo = false; }
    };
    revisar();
    const t = setInterval(revisar, CADA_MS);
    return () => {
      vivo = false;
      clearInterval(t); clearTimeout(t0);
      ctx.removeEventListener('statechange', estado);
      document.removeEventListener('pointerdown', activar);
      document.removeEventListener('keydown', activar);
      ctx.close().catch(() => {});
    };
  }, []);

  if (!bloqueado) return null;
  return (
    <div className="activar-avisos" role="status">
      <span className="aa-ico"><Icono n="campana" size={20} /></span>
      <div className="aa-texto"><strong><b className="aa-largo">El sonido está apagado</b><b className="aa-corto">Sonido apagado</b></strong><span>Toca la pantalla una vez para oír los avisos de pedidos.</span></div>
      <div className="aa-acciones"><button className="btn btn-primario btn-chico" onClick={() => contexto.current?.resume()}><span className="aa-largo">Activar sonido</span><span className="aa-corto">Activar</span></button></div>
    </div>
  );
}
