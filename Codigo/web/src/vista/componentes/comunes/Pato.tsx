import type { CSSProperties } from 'react';

// Mascota de Chimba e' Parche: la ilustración del pato (public/marca/pato.webp).
// «escena»: la ilustración completa en una tarjeta con el aro de la marca (turquesa → amarillo).
// «cara»: un círculo con la cabeza del pato, para estados vacíos y avisos.
export default function Pato({
  tipo = 'cara',
  tam,
  className = '',
}: {
  tipo?: 'cara' | 'escena';
  tam?: number;
  className?: string;
}) {
  if (tipo === 'escena') {
    return (
      <span className={`pato pato-escena ${className}`}>
        <img
          src="/marca/pato.webp"
          alt="La mascota de Chimba e' Parche en el local"
          width={1312}
          height={1199}
          loading="lazy"
          decoding="async"
        />
      </span>
    );
  }

  return (
    <span
      className={`pato pato-cara ${className}`}
      role="img"
      aria-label="La mascota de Chimba e' Parche"
      style={tam ? ({ '--pato': `${tam}px` } as CSSProperties) : undefined}
    >
      <span className="pato-foto" />
    </span>
  );
}
