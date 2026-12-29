import { lazy, Suspense, useState } from 'react';
import type { Lugar, Punto } from './MapaUbicacion';
import Icono from './Icono';

// El mapa (Leaflet) solo se descarga cuando alguien lo abre.
const MapaUbicacion = lazy(() => import('./MapaUbicacion'));

/** Enlace para abrir un punto en Google Maps (sirve en el celular y en el PC). */
export const enlaceGoogleMaps = (p: Punto) =>
  `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;

/**
 * «Seleccionar en mapa» debajo de cualquier campo de dirección.
 * - Con `cambiar`, el punto se guarda y queda el enlace «Ver en Google Maps».
 * - Sin `cambiar` (soloTexto), el mapa solo sirve para llenar la dirección escrita.
 */
export default function SeleccionarEnMapa({
  punto = null,
  cambiar,
  alElegir,
  ciudad,
  titulo,
  boton = 'Usar este punto',
}: {
  punto?: Punto | null;
  cambiar?: (p: Punto | null) => void;
  alElegir?: (lugar: Lugar | null, p: Punto) => void;
  ciudad?: string;
  titulo?: string;
  /** Texto del botón para confirmar el punto. */
  boton?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const marcado = !!cambiar && !!punto;

  return (
    <div className={`sel-mapa ${marcado ? 'marcado' : ''}`}>
      {marcado ? (
        <>
          <span className="sel-mapa-ok">
            <Icono n="check" size={15} /> Ubicación marcada en el mapa
          </span>
          <a href={enlaceGoogleMaps(punto!)} target="_blank" rel="noopener noreferrer">
            Ver en Google Maps
          </a>
          <button type="button" onClick={() => setAbierto(true)}>
            Cambiar
          </button>
          <button type="button" className="quitar" onClick={() => cambiar!(null)}>
            Quitar
          </button>
        </>
      ) : (
        <button type="button" onClick={() => setAbierto(true)}>
          <Icono n="pin" size={15} /> Seleccionar en mapa
        </button>
      )}
      {abierto && (
        <Suspense
          fallback={
            <div className="hoja-fondo">
              <div className="spinner" style={{ margin: 'auto' }} />
            </div>
          }
        >
          <MapaUbicacion
            inicial={punto}
            ciudad={ciudad}
            titulo={titulo}
            boton={boton}
            cerrar={() => setAbierto(false)}
            listo={(p, lugar) => {
              setAbierto(false);
              cambiar?.(p);
              alElegir?.(lugar, p);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
