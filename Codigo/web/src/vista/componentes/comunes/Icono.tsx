// Iconos de línea dibujados a mano (trazo 1.75, viewBox 24) para no depender de emojis.
const TRAZOS: Record<string, string> = {
  carrito:
    'M3 4h2l2.2 10.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L20.5 8H6.2 M9.5 20h.01 M17 20h.01',
  salir: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3 M10 16l-4-4 4-4 M6 12h10',
  mas: 'M12 5v14 M5 12h14',
  menos: 'M5 12h14',
  cerrar: 'M6 6l12 12 M18 6L6 18',
  nota: 'M5 4h10l4 4v12H5z M15 4v4h4 M8 12h8 M8 16h5',
  moto: 'M5.5 17.5a2.5 2.5 0 1 0 0-.01 M18.5 17.5a2.5 2.5 0 1 0 0-.01 M8 17h7l3-6h-4l-2-4H9 M14 11l-3 6',
  buscar: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20 20l-4-4',
  reloj: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3 2',
  flecha: 'M5 12h14 M13 6l6 6-6 6',
  atras: 'M19 12H5 M11 6l-6 6 6 6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  campana: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z M10 20.5a2 2 0 0 0 4 0',
  cuenta: 'M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21z M9 8h6 M9 12h6 M9 16h3',
  mesa: 'M3 10h18 M12 10v9 M8 19h8',
  usuario: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21a8 8 0 0 1 16 0',
  cubiertos: 'M7 3v8 M5 3v5a2 2 0 0 0 4 0V3 M7 11v10 M17 21V3c-2 1-3 4-3 7h3',
  casa: 'M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z',
  bolsa: 'M5 8h14l-1 12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z M9 8V6a3 3 0 0 1 6 0v2',
  pin: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  tarjeta: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 10h18 M7 15h4',
  billete: 'M3 7h18v10H3z M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z M6 10v4 M18 10v4',
  celular: 'M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M11 18h2',
  editar: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z M13.5 6.5l4 4',
  basura: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6',
  calendario: 'M4 6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v14H4z M4 10h16 M8 3v4 M16 3v4',
  personas:
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M2.5 20a6.5 6.5 0 0 1 13 0 M16 4.3a3.5 3.5 0 0 1 0 6.4 M18 14a6.5 6.5 0 0 1 3.5 6',
  ajustes: 'M4 6h9 M17 6h3 M4 12h3 M11 12h9 M4 18h11 M19 18h1 M15 4v4 M9 10v4 M17 16v4',
  grafica: 'M4 20V10 M10 20V4 M16 20v-7 M21 20H3',
  historial: 'M4 12a8 8 0 1 0 2.4-5.7L4 8.5 M4 4v4.5h4.5 M12 8v4l3 2',
  chevron: 'M9 6l6 6-6 6',
  abajo: 'M6 9l6 6 6-6',
  puntos: 'M5 12h.01 M12 12h.01 M19 12h.01',
  ojo: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  ojo_no:
    'M3 3l18 18 M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2 M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6 M9.9 9.9a3 3 0 0 0 4.2 4.2',
  alerta: 'M12 4l9 16H3z M12 10v4 M12 17h.01',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 11v5 M12 8h.01',
  fuego:
    'M12 21c-4 0-6.5-2.8-6.5-6.2 0-3.7 3-5.6 3.8-9.3 2.4 1.5 3.4 3.6 3.2 5.8 1-.6 1.8-1.7 2-3 2 1.8 4 4.3 4 6.8 0 3.4-2.5 5.9-6.5 5.9z',
  repetir: 'M4 12a8 8 0 0 1 13.7-5.6L20 9 M20 4v5h-5 M20 12a8 8 0 0 1-13.7 5.6L4 15 M4 20v-5h5',
  llave: 'M14.5 9.5a4 4 0 1 0-3 3L3 21h3v-2h2v-2h2l1.5-1.5 M16.5 7.5h.01',
  // Comida
  hamburguesa:
    'M4 10a8 5 0 0 1 16 0z M3.5 13.5h17 M4 16.5h16a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z M9 7.5h.01 M12 6.5h.01 M15 7.5h.01',
  perro:
    'M3 13a4 4 0 0 0 4 4h10a4 4 0 0 0 4-4z M2.5 12.5c0-1.5 1-2.5 2.5-2.5h14c1.5 0 2.5 1 2.5 2.5 M6 10c1-1.2 2-1.2 3 0s2 1.2 3 0 2-1.2 3 0 2 1.2 3 0',
  papas: 'M6 10l1.5 11h9L18 10z M8 10V4 M11 10V3 M14 10V4 M17 10V5.5 M6 10h12',
  alas: 'M7 18c-2.5-1-3.5-4-2-6.5C7 8 11 6 15 5c2-.5 4 1 3.5 3-.8 3.2-3.5 6.5-7 8.6 M11.5 16.6 13 20 M9.5 17.5l1 3',
  sandwich: 'M3 11l9-6 9 6z M3 11v2h18v-2 M4 13c1 2 3 2 4 0s3-2 4 0 3 2 4 0 3-2 4 0 M3 16h18v3H3z',
  bebida: 'M7 7h10l-1.2 13.2a1 1 0 0 1-1 .8H9.2a1 1 0 0 1-1-.8z M12 7l2-4h3 M7.5 12h9',
  plancha:
    'M3 12h14v4a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z M17 13h4 M7 9c0-1.5 1-1.5 1-3 M11 9c0-1.5 1-1.5 1-3',
  adicion:
    'M3 11h18 M4 11a8 7 0 0 0 16 0 M9 21h6 M12 18v3 M9 7c0-1.2 1-1.2 1-2.5 M14 7c0-1.2 1-1.2 1-2.5',
  estrella: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z',
};

export type NombreIcono = keyof typeof TRAZOS;

export default function Icono({
  n,
  size = 20,
  className,
}: {
  n: NombreIcono;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d={TRAZOS[n]} />
    </svg>
  );
}
