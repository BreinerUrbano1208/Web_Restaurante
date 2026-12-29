import { useEffect, useRef, useState } from 'react';
import { pedidos, salon } from '../../../modelo/api/endpoints';
import type { Novedad, Rol, Timbre } from '../../../modelo/api/types';
import { NOTA_CAMBIADA } from '../../../modelo/reglas/notasCocina';
import Icono from './Icono';

// Audios del restaurante (public/sonidos). Suenan con la web abierta, en cualquier pantalla del personal.
const AUDIOS = ['cancelado', 'cocina', 'domicilio', 'nuevo-pedido', 'listo'] as const;
type Audio = (typeof AUDIOS)[number];
const CADA_MS = 5000;

// Vibración de cada aviso (ms: vibra, pausa, vibra…), para reconocerlo sin mirar. Solo Android: iPhone no deja vibrar a las webs.
const DOS_CORTAS = [200, 120, 200];

const VIBRACION: Record<Audio, number[]> = {
  cancelado: [900],
  cocina: DOS_CORTAS,
  domicilio: DOS_CORTAS,
  'nuevo-pedido': DOS_CORTAS,
  listo: [200, 120, 200, 120, 200],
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
      if (rol === 'cajero' && p.takenByRole !== 'cajero')
        suenan.add(p.type === 'domicilio' ? 'domicilio' : 'nuevo-pedido');
    }

    if (
      p.status === 'LISTO' &&
      p.type === 'mesa' &&
      previo?.status !== 'LISTO' &&
      (rol === 'mesero' || rol === 'cajero')
    )
      suenan.add('listo');
  }

  return AUDIOS.filter((a) => suenan.has(a));
}

// Timbre de cocina: el aviso se ve 2 minutos. "Voy" cierra ese timbre y los anteriores (se guarda la hora del último cerrado).
const TIMBRE_VISIBLE_MS = 2 * 60 * 1000;
const TIMBRE_VISTO = 'restapp.timbre.visto';
const claveTimbre = (t: Timbre) => `${t.id}-${t.at}`;
const vistoHasta = () => Number(localStorage.getItem(TIMBRE_VISTO)) || 0;
const yaVisto = (t: Timbre) => t.at <= vistoHasta();

const marcarVisto = (t: Timbre) => {
  try {
    localStorage.setItem(TIMBRE_VISTO, String(Math.max(t.at, vistoHasta())));
  } catch {
    /* sin almacenamiento: solo se cierra en esta pestaña */
  }
};

/** Vigila los pedidos y pone el audio y la vibración que le tocan a este rol. */
export default function Sonidos({ rol }: { rol: Rol }) {
  const [bloqueado, setBloqueado] = useState(false);
  const [timbre, setTimbre] = useState<Timbre | null>(null);
  const contexto = useRef<AudioContext | null>(null);
  // En una referencia: al cambiar de pantalla el administrador cambia de avisos sin volver a empezar.
  const actual = useRef(rol);

  useEffect(() => {
    actual.current = rol;
  }, [rol]);

  useEffect(() => {
    if (typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext();
    contexto.current = ctx;
    let vivo = true;
    const buffers = new Map<Audio, Promise<AudioBuffer>>();

    const cargar = (a: Audio) => {
      let b = buffers.get(a);

      if (!b) {
        b = fetch(`/sonidos/${a}.mp3`)
          .then((r) => {
            if (!r.ok) throw new Error(a);
            return r.arrayBuffer();
          })
          .then((x) => ctx.decodeAudioData(x));
        b.catch(() => buffers.delete(a)); // se reintenta la próxima vez
        buffers.set(a, b);
      }

      return b;
    };

    AUDIOS.forEach((a) => {
      cargar(a).catch(() => {});
    });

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
        } catch {
          /* sin este audio se sigue con el resto */
        }
      }
    };

    // Timbre de cocina: suena public/sonidos/timbre.wav; si ese archivo no está, un ding-dong hecho con el navegador.
    let timbreMp3: Promise<AudioBuffer> | null = null;

    const cargarTimbre = () => {
      timbreMp3 ??= fetch('/sonidos/timbre.wav')
        .then((r) => {
          if (!r.ok || !(r.headers.get('content-type') || '').includes('audio'))
            throw new Error('timbre');

          return r.arrayBuffer();
        })
        .then((x) => ctx.decodeAudioData(x));
      timbreMp3.catch(() => {});
      return timbreMp3;
    };

    cargarTimbre();

    const campana = async () => {
      if (!vivo || ctx.state !== 'running') return;

      try {
        const buffer = await cargarTimbre();
        if (!vivo) return;
        const f = ctx.createBufferSource();
        f.buffer = buffer;
        f.connect(ctx.destination);
        const inicio = Math.max(ctx.currentTime, libre);
        f.start(inicio);
        // Como una campana real tocada varias veces: el siguiente golpe entra mientras la anterior aún suena.
        libre = inicio + 0.6;
        return;
      } catch {
        /* sin archivo: ding-dong */
      }

      const t0 = Math.max(ctx.currentTime, libre);

      [
        [988, 0],
        [784, 0.38],
        [988, 1.0],
        [784, 1.38],
      ].forEach(([hz, d]) => {
        for (const [mult, vol] of [
          [1, 0.42],
          [2.01, 0.12],
        ]) {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = 'sine';
          o.frequency.value = hz * mult;
          g.gain.setValueAtTime(0.0001, t0 + d);
          g.gain.exponentialRampToValueAtTime(vol, t0 + d + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.9);
          o.connect(g).connect(ctx.destination);
          o.start(t0 + d);
          o.stop(t0 + d + 0.95);
        }
      });
      libre = t0 + 2.5;
    };

    // El navegador no deja sonar nada hasta que la persona toca la página una vez.
    const estado = () => {
      if (vivo) setBloqueado(ctx.state !== 'running');
    };

    const activar = () => {
      if (ctx.state !== 'running')
        ctx
          .resume()
          .then(estado)
          .catch(() => {});
    };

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
      } catch {
        /* sin conexión: se compara cuando vuelva */
      } finally {
        pidiendo = false;
      }
    };

    // Cocina no se oye a sí misma; el resto del personal sí (el administrador fuera de la pantalla de cocina).
    const conocidos = new Set<string>();
    let primeraVez = true;

    const revisarTimbre = async () => {
      if (actual.current === 'cocina') return;

      try {
        const lista = await salon.timbres();
        if (!vivo) return;
        const nuevos = lista.filter((x) => !conocidos.has(claveTimbre(x)));
        lista.forEach((x) => conocidos.add(claveTimbre(x)));

        const vigente = [...lista]
          .reverse()
          .find((x) => Date.now() - x.at < TIMBRE_VISIBLE_MS && !yaVisto(x));

        setTimbre((v) =>
          vigente ? (v && claveTimbre(v) === claveTimbre(vigente) ? v : vigente) : null,
        );

        if (nuevos.length && !primeraVez) {
          // Una campana por cada toque de cocina (máximo 3 seguidas).
          for (let k = 0; k < Math.min(3, nuevos.length); k++) await campana();
          if ('vibrate' in navigator) navigator.vibrate([400, 150, 400, 150, 400]);
        }

        primeraVez = false;
      } catch {
        /* sin conexión: se revisa en la próxima vuelta */
      }
    };

    // En cocina la misma campana avisa que cambió la observación de un pedido.
    const notaCambiada = () => {
      campana();
      if ('vibrate' in navigator) navigator.vibrate([400, 150, 400]);
    };

    window.addEventListener(NOTA_CAMBIADA, notaCambiada);

    revisar();
    revisarTimbre();

    const t = setInterval(() => {
      revisar();
      revisarTimbre();
    }, CADA_MS);

    return () => {
      vivo = false;
      clearInterval(t);
      clearTimeout(t0);
      window.removeEventListener(NOTA_CAMBIADA, notaCambiada);
      ctx.removeEventListener('statechange', estado);
      document.removeEventListener('pointerdown', activar);
      document.removeEventListener('keydown', activar);
      ctx.close().catch(() => {});
    };
  }, []);

  const aviso = timbre && (
    <div className="timbre-aviso" role="alert">
      <span className="ta-ico">
        <Icono n="campana" size={22} />
      </span>
      <div className="ta-texto">
        <strong>Cocina te llama</strong>
        <span>{timbre.reason || 'Pasa por la cocina, por favor.'}</span>
      </div>
      <button
        className="btn btn-primario btn-chico"
        onClick={() => {
          marcarVisto(timbre);
          setTimbre(null);
        }}
      >
        Voy
      </button>
    </div>
  );
  if (!bloqueado) return aviso;

  return (
    <>
      {aviso}
      <div className="activar-avisos" role="status">
        <span className="aa-ico">
          <Icono n="campana" size={20} />
        </span>
        <div className="aa-texto">
          <strong>
            <b className="aa-largo">El sonido está apagado</b>
            <b className="aa-corto">Sonido apagado</b>
          </strong>
          <span>Toca la pantalla una vez para oír los avisos de pedidos.</span>
        </div>
        <div className="aa-acciones">
          <button className="btn btn-primario btn-chico" onClick={() => contexto.current?.resume()}>
            <span className="aa-largo">Activar sonido</span>
            <span className="aa-corto">Activar</span>
          </button>
        </div>
      </div>
    </>
  );
}
