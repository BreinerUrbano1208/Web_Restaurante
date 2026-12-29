import { dibujoComida } from '../tienda/Comida';

// Mascota propia del restaurante: un patico parcero con gorro de chef, pañoleta y su salchipapa.
// Es un personaje original (no copia a ningún personaje de dibujos animados).
export default function Mascota({ className = '' }: { className?: string }) {
  const pluma = '#ffd65c';
  const plumaSombra = '#f4bb3a';
  const pico = '#f59a45';

  return (
    <svg
      className={`mascota ${className}`}
      viewBox="0 0 260 280"
      role="img"
      aria-label="Patico parcero con una salchipapa"
    >
      <ellipse
        cx="130"
        cy="266"
        rx="78"
        ry="9"
        fill="rgb(40 25 15 / 14%)"
        className="mascota-sombra"
      />
      <g className="mascota-cuerpo">
        {/* patas */}
        <path d="M92 246 q-18 4 -22 14 h40 q-2 -10 -18 -14z" fill={pico} />
        <path d="M168 246 q-18 4 -22 14 h40 q-2 -10 -18 -14z" fill={pico} />
        {/* cuerpo */}
        <ellipse cx="130" cy="192" rx="74" ry="64" fill={pluma} />
        <ellipse cx="130" cy="206" rx="48" ry="42" fill="#fff0b8" />
        {/* ala que saluda */}
        <g className="mascota-ala">
          <path d="M62 176 C34 160 30 122 46 112 C58 106 70 130 76 160 Z" fill={plumaSombra} />
          <path
            d="M46 112 c-6 -4 -12 2 -8 8 M52 110 c-4 -6 -12 -2 -9 5"
            stroke={plumaSombra}
            strokeWidth="5"
            strokeLinecap="round"
            fill="none"
          />
        </g>
        {/* pañoleta */}
        <path d="M78 140 Q130 168 182 140 L170 160 Q130 182 90 160 Z" fill="#f2826d" />
        <path d="M118 160 L130 196 L142 160 Z" fill="#e96d57" />
        {[96, 116, 140, 162, 130].map((x, i) => (
          <circle
            key={i}
            cx={x}
            cy={i === 4 ? 178 : 154 + (i % 2) * 3}
            r="2.6"
            fill="#fff"
            opacity=".9"
          />
        ))}
        {/* cabeza */}
        <circle cx="130" cy="98" r="54" fill={pluma} />
        <path
          d="M110 46 q6 -10 14 -2 q4 -12 12 -2"
          stroke={plumaSombra}
          strokeWidth="5"
          strokeLinecap="round"
          fill="none"
        />
        {/* gorro de chef */}
        <g className="mascota-gorro">
          <rect
            x="92"
            y="38"
            width="76"
            height="20"
            rx="8"
            fill="#fff"
            stroke="#e8e1d6"
            strokeWidth="2"
          />
          <circle cx="104" cy="28" r="18" fill="#fff" />
          <circle cx="130" cy="18" r="22" fill="#fff" />
          <circle cx="156" cy="28" r="18" fill="#fff" />
          <rect x="92" y="38" width="76" height="6" fill="#fff" />
          <path d="M108 40 v14 M130 40 v14 M152 40 v14" stroke="#efe8dc" strokeWidth="2" />
        </g>
        {/* ojos */}
        <g className="mascota-ojos">
          <ellipse cx="110" cy="92" rx="11" ry="13" fill="#fff" />
          <ellipse cx="150" cy="92" rx="11" ry="13" fill="#fff" />
          <circle cx="112" cy="95" r="6.5" fill="#2b2320" />
          <circle cx="148" cy="95" r="6.5" fill="#2b2320" />
          <circle cx="114" cy="92" r="2.2" fill="#fff" />
          <circle cx="150" cy="92" r="2.2" fill="#fff" />
        </g>
        <path
          d="M98 74 q12 -8 22 -2 M140 72 q10 -6 22 2"
          stroke="#c98c1e"
          strokeWidth="3.5"
          strokeLinecap="round"
          fill="none"
        />
        {/* cachetes */}
        <ellipse cx="92" cy="116" rx="10" ry="6" fill="#f7a08f" opacity=".7" />
        <ellipse cx="168" cy="116" rx="10" ry="6" fill="#f7a08f" opacity=".7" />
        {/* pico sonriente */}
        <path d="M104 112 Q130 104 156 112 Q152 136 130 138 Q108 136 104 112 Z" fill={pico} />
        <path d="M110 118 Q130 128 150 118 Q146 132 130 133 Q114 132 110 118 Z" fill="#b8552a" />
        <path d="M118 127 q12 6 24 0" fill="#f47c6a" />
        <path
          d="M108 112 Q130 106 152 112"
          stroke="#fbb871"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
        {/* ala que sostiene la salchipapa */}
        <g className="mascota-plato">
          <g transform="translate(150 122) scale(.92)">
            <path
              className="vapor"
              d="M30 10 q-6 -10 0 -18 q6 -8 0 -16"
              stroke="#fff"
              strokeWidth="4"
              fill="none"
              strokeLinecap="round"
              opacity=".8"
            />
            <path
              className="vapor dos"
              d="M60 6 q-6 -10 0 -18 q6 -8 0 -16"
              stroke="#fff"
              strokeWidth="4"
              fill="none"
              strokeLinecap="round"
              opacity=".8"
            />
            <svg x="-14" y="0" width="120" height="120" viewBox="0 0 120 120" overflow="visible">
              {dibujoComida({ tipo: 'salchipapa' })}
            </svg>
          </g>
          <path
            d="M186 196 C206 196 222 186 218 176 C214 168 200 172 188 178 Z"
            fill={plumaSombra}
          />
        </g>
      </g>
    </svg>
  );
}
