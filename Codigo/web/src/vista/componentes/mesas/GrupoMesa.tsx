import type { ReactNode } from 'react';
import Icono from '../comunes/Icono';

/** Marco que junta los pedidos de una misma mesa. Con uno solo no agrega nada. */
export default function GrupoMesa({
  mesa,
  cuantos,
  children,
  pie,
  completa,
}: {
  mesa: number | null;
  cuantos: number;
  children: ReactNode;
  pie?: ReactNode;
  /** Ya salió todo lo de la mesa: el bloque se pinta de un verde suave. */
  completa?: boolean;
}) {
  if (cuantos < 2) return <>{children}</>;

  return (
    <section
      className={`grupo-mesa ${completa ? 'completa' : ''}`}
      aria-label={`Mesa ${mesa}, ${cuantos} pedidos juntos`}
    >
      <div className="grupo-mesa-cabeza">
        <Icono n="mesa" size={17} />
        <strong>Mesa {mesa}</strong>
        <span>
          {completa ? (
            <>
              <Icono n="check" size={14} /> Completa · {cuantos} pedidos
            </>
          ) : (
            `${cuantos} pedidos juntos`
          )}
        </span>
      </div>
      <div className="grupo-mesa-lista">{children}</div>
      {pie && <div className="grupo-mesa-pie">{pie}</div>}
    </section>
  );
}
