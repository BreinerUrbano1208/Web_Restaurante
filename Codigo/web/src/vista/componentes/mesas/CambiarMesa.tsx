import { useState } from 'react';
import { publico, salon } from '../../../modelo/api/endpoints';
import { moverBorrador } from '../../../controlador/hooks/borradorMesa';
import { useAccion, useDatos } from '../../../controlador/hooks/hooks';
import { avisar } from '../comunes/Avisos';
import Icono from '../comunes/Icono';
import { Aviso, Hoja } from '../comunes/ui';

/** Ventana para pasar todo lo de una mesa a otra. Solo se puede elegir una mesa libre. */
export default function CambiarMesa({
  mesa,
  cerrar,
  listo,
}: {
  mesa: number;
  cerrar: () => void;
  listo: (nueva: number) => void;
}) {
  const { datos, error: errorCarga } = useDatos(publico.mesas, 6000);
  const [elegida, setElegida] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();
  const otras = datos?.filter((m) => m.number !== mesa);
  // Si alguien ocupa la mesa mientras la ventana está abierta, deja de estar elegida.
  const destino = otras?.find((m) => m.number === elegida && !m.occupied);

  const mover = () =>
    destino &&
    ejecutar(async () => {
      setError(null);
      const r = await salon.moverMesa(mesa, destino.number);
      moverBorrador(mesa, r.to);
      avisar(`Todo lo de la mesa ${mesa} pasó a la mesa ${r.to}`);
      cerrar();
      listo(r.to);
    }, setError);

  return (
    <Hoja
      titulo="Cambiar de mesa"
      icono="mesa"
      cerrar={cerrar}
      sub={`¿A cuál pasas todo lo de la mesa ${mesa}?`}
      pie={
        <button
          className="btn btn-primario btn-grande"
          disabled={ocupado || !destino}
          onClick={mover}
        >
          <Icono n="flecha" size={18} />{' '}
          {!destino ? 'Elige una mesa libre' : `Pasar a la mesa ${destino.number}`}
        </button>
      }
    >
      <div className="form">
        {errorCarga && !datos && <Aviso>{errorCarga}</Aviso>}
        {!otras && !errorCarga && <div className="esqueleto" style={{ height: 160 }} />}
        {otras && !otras.some((m) => !m.occupied) && (
          <Aviso tipo="info">No hay ninguna mesa libre en este momento.</Aviso>
        )}
        {!!otras?.length && (
          <div className="cambiar-mesas" role="group" aria-label="Mesas">
            {otras.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={m.occupied}
                aria-pressed={destino?.id === m.id}
                className={destino?.id === m.id ? 'sel' : ''}
                onClick={() => {
                  setElegida(m.number);
                  setError(null);
                }}
              >
                <strong>{m.number}</strong>
                <span>{m.occupied ? 'Ocupada' : 'Libre'}</span>
              </button>
            ))}
          </div>
        )}
        {error && <Aviso>{error}</Aviso>}
      </div>
    </Hoja>
  );
}
