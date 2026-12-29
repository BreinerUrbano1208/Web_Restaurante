import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { avisar } from './Avisos';
import Icono from './Icono';
import { Hoja } from './ui';

// Mapa de OpenStreetMap para marcar dónde entregar el domicilio (gratis, sin llaves).
// La búsqueda y el nombre de la calle salen de Nominatim (el buscador de OpenStreetMap).

export interface Punto {
  lat: number;
  lng: number;
}

export interface Lugar {
  direccion: string;
  barrio: string;
  texto: string;
}

interface Resultado {
  lat: string;
  lon: string;
  display_name: string;
}

const COLOMBIA: [number, number] = [4.65, -74.1];
const NOMINATIM = 'https://nominatim.openstreetmap.org';

async function nombreDelPunto(p: Punto): Promise<Lugar | null> {
  try {
    const r = await fetch(
      `${NOMINATIM}/reverse?format=jsonv2&lat=${p.lat}&lon=${p.lng}&zoom=18&addressdetails=1&accept-language=es`,
    );
    if (!r.ok) return null;
    const d = await r.json();
    const a = d.address ?? {};

    return {
      direccion: [a.road, a.house_number].filter(Boolean).join(' '),
      barrio: a.neighbourhood || a.suburb || a.quarter || a.residential || a.city_district || '',
      texto: String(d.display_name ?? '')
        .split(',')
        .slice(0, 3)
        .join(','),
    };
  } catch {
    return null;
  }
}

const icono = L.divIcon({
  className: 'pin-mapa',
  html: '<span></span>',
  iconSize: [36, 46],
  iconAnchor: [18, 44],
});

export default function MapaUbicacion({
  inicial,
  ciudad,
  cerrar,
  listo,
  titulo = '¿Dónde te lo llevamos?',
  boton = 'Entregar aquí',
}: {
  inicial: Punto | null;
  ciudad?: string;
  titulo?: string;
  boton?: string;
  cerrar: () => void;
  listo: (p: Punto, lugar: Lugar | null) => void;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const pin = useRef<L.Marker | null>(null);
  const [punto, setPunto] = useState<Punto | null>(inicial);
  const [lugar, setLugar] = useState<Lugar | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState<Resultado[] | null>(null);
  const [ubicando, setUbicando] = useState(false);
  const turno = useRef(0);

  const poner = (p: Punto, centrar = false) => {
    const m = mapa.current;
    if (!m) return;

    if (!pin.current) {
      pin.current = L.marker([p.lat, p.lng], { icon: icono, draggable: true, autoPan: true }).addTo(
        m,
      );

      pin.current.on('dragend', () => {
        const ll = pin.current!.getLatLng();
        poner({ lat: ll.lat, lng: ll.lng });
      });
    } else pin.current.setLatLng([p.lat, p.lng]);

    if (centrar) m.setView([p.lat, p.lng], Math.max(m.getZoom(), 17));
    const redondo = { lat: Math.round(p.lat * 1e6) / 1e6, lng: Math.round(p.lng * 1e6) / 1e6 };
    setPunto(redondo);
    setLugar(null);
    const yo = ++turno.current;

    nombreDelPunto(redondo).then((l) => {
      if (yo === turno.current) setLugar(l);
    });
  };

  useEffect(() => {
    const m = L.map(caja.current!, { zoomControl: true, attributionControl: true }).setView(
      inicial ? [inicial.lat, inicial.lng] : COLOMBIA,
      inicial ? 17 : 6,
    );

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(m);
    mapa.current = m;
    m.on('click', (e: L.LeafletMouseEvent) => poner({ lat: e.latlng.lat, lng: e.latlng.lng }));

    if (inicial) poner(inicial);
    else if (ciudad?.trim()) {
      // Empieza en la ciudad del restaurante.
      fetch(
        `${NOMINATIM}/search?format=jsonv2&limit=1&countrycodes=co&accept-language=es&q=${encodeURIComponent(ciudad)}`,
      )
        .then((r) => r.json())
        .then((d: Resultado[]) => {
          if (d[0] && !pin.current) m.setView([Number(d[0].lat), Number(d[0].lon)], 14);
        })
        .catch(() => {});
    }

    // La ventana entra con animación: el mapa recalcula su tamaño cuando ya se ve completa.
    const t = setTimeout(() => m.invalidateSize(), 320);

    return () => {
      clearTimeout(t);
      m.remove();
      mapa.current = null;
      pin.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const buscar = async (e: FormEvent) => {
    e.preventDefault();
    const texto = q.trim();
    if (texto.length < 3 || !mapa.current) return;
    setBuscando(true);

    try {
      const b = mapa.current.getBounds();

      const caja =
        mapa.current.getZoom() >= 10
          ? `&viewbox=${b.getWest()},${b.getNorth()},${b.getEast()},${b.getSouth()}`
          : '';

      const r = await fetch(
        `${NOMINATIM}/search?format=jsonv2&limit=5&countrycodes=co&accept-language=es${caja}&q=${encodeURIComponent(`${texto}${ciudad ? `, ${ciudad}` : ''}`)}`,
      );
      setResultados(r.ok ? await r.json() : []);
    } catch {
      setResultados([]);
    } finally {
      setBuscando(false);
    }
  };

  const miUbicacion = () => {
    if (!navigator.geolocation) {
      avisar('Este navegador no comparte la ubicación.', 'error');
      return;
    }

    setUbicando(true);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUbicando(false);
        poner({ lat: pos.coords.latitude, lng: pos.coords.longitude }, true);
      },
      () => {
        setUbicando(false);

        avisar(
          'No pudimos ver tu ubicación. Revisa el permiso del navegador o marca el punto a mano.',
          'error',
        );
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  return (
    <Hoja
      titulo={titulo}
      icono="pin"
      tono="coral"
      ancha
      cerrar={cerrar}
      sub="Toca el mapa o arrastra el pin hasta tu puerta."
      pie={
        <>
          <button className="btn btn-borde" onClick={miUbicacion} disabled={ubicando}>
            <Icono n="pin" size={17} /> {ubicando ? 'Buscando…' : 'Usar mi ubicación'}
          </button>
          <button
            className="btn btn-primario btn-grande"
            style={{ flex: 1 }}
            disabled={!punto}
            onClick={() => punto && listo(punto, lugar)}
          >
            <Icono n="check" size={18} /> {punto ? boton : 'Marca un punto'}
          </button>
        </>
      }
    >
      <form className="mapa-buscar" onSubmit={buscar}>
        <label className="buscador">
          <Icono n="buscar" size={18} />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setResultados(null);
            }}
            placeholder="Busca tu barrio, conjunto o una calle"
            aria-label="Buscar en el mapa"
          />
        </label>
        <button className="btn btn-suave" disabled={buscando || q.trim().length < 3}>
          {buscando ? 'Buscando…' : 'Buscar'}
        </button>
      </form>
      {resultados && (
        <ul className="mapa-resultados">
          {resultados.length === 0 && (
            <li className="muted chico">
              No encontramos ese lugar. Prueba con el barrio o mueve el mapa.
            </li>
          )}
          {resultados.map((r) => (
            <li key={`${r.lat},${r.lon}`}>
              <button
                type="button"
                onClick={() => {
                  setResultados(null);
                  poner({ lat: Number(r.lat), lng: Number(r.lon) }, true);
                }}
              >
                <Icono n="pin" size={15} /> {r.display_name.split(',').slice(0, 4).join(',')}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div
        ref={caja}
        className="mapa-caja"
        role="application"
        aria-label="Mapa para marcar la entrega"
      />
      <div className="mapa-lugar" aria-live="polite">
        {!punto ? (
          <span className="muted">Aún no has marcado el punto.</span>
        ) : lugar ? (
          <>
            <Icono n="pin" size={16} />{' '}
            <span>
              <strong>{lugar.direccion || 'Punto marcado'}</strong>
              {lugar.barrio && ` · ${lugar.barrio}`}
              <small>{lugar.texto}</small>
            </span>
          </>
        ) : (
          <span className="muted">
            <Icono n="pin" size={16} /> Punto marcado ({punto.lat.toFixed(5)},{' '}
            {punto.lng.toFixed(5)})
          </span>
        )}
      </div>
    </Hoja>
  );
}
