import type { ReactNode } from 'react';

// Ilustraciones propias de cada comida (no son fotos de internet).
// Se elige una según el nombre, la categoría y la descripción del producto,
// para que ningún producto sin foto se vea vacío.

export type TipoComida =
  | 'hamburguesa'
  | 'perro'
  | 'salchipapa'
  | 'papas'
  | 'alas'
  | 'combo-alas'
  | 'sandwich'
  | 'filete'
  | 'bandeja'
  | 'maduro'
  | 'tortilla'
  | 'mazorcada'
  | 'gaseosa'
  | 'cerveza'
  | 'michelada'
  | 'agua'
  | 'vaso'
  | 'jarra'
  | 'soda'
  | 'cajita'
  | 'queso'
  | 'huevos'
  | 'chorizo'
  | 'salchicha'
  | 'tocineta'
  | 'chicharron'
  | 'costilla'
  | 'carne'
  | 'pollo'
  | 'tazon'
  | 'nuggets';

export interface Eleccion {
  tipo: TipoComida;
  color?: string;
  color2?: string;
}

const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const SABORES: [RegExp, string][] = [
  [/mora|frutos rojos/, '#b874b0'],
  [/fresa/, '#f08396'],
  [/cerez/, '#f28ba0'],
  [/mango/, '#f7b552'],
  [/lulo/, '#c6d86c'],
  [/maracu/, '#f5cc48'],
  [/coco/, '#f1e9da'],
  [/naranja|tropical/, '#f7a650'],
  [/uva/, '#9b6fbf'],
  [/manzana/, '#e8604f'],
  [/lima|limon|limonada/, '#cde79c'],
];

function sabor(texto: string, porDefecto: string) {
  for (const [re, c] of SABORES) if (re.test(texto)) return c;
  return porDefecto;
}

// Mezcla el color con blanco, para las bebidas en leche.
function aclarar(hex: string, k = 0.45) {
  const n = parseInt(hex.slice(1), 16);
  const m = (v: number) => Math.round(v + (255 - v) * k);
  return `rgb(${m(n >> 16)} ${m((n >> 8) & 255)} ${m(n & 255)})`;
}

export function elegirComida(titulo: string, cat?: string | null, desc?: string | null): Eleccion {
  const t = sinTildes(titulo);
  const c = sinTildes(cat ?? '');
  const d = sinTildes(desc ?? '');
  const leche = /leche/.test(t);

  // Bebidas
  if (/michelada/.test(t)) return { tipo: 'michelada' };
  if (/cerveza/.test(t)) return { tipo: 'cerveza' };
  if (/coca/.test(t)) return { tipo: 'gaseosa', color: '#5a2b22', color2: '#e5483b' };

  if (/postobon|gaseosa|pepsi/.test(t))
    return { tipo: 'gaseosa', color: '#f1a43c', color2: '#2f6fb3' };

  if (/bretana/.test(t)) return { tipo: 'gaseosa', color: '#dfeef0', color2: '#e5483b' };
  if (/h20|h2o|saborizada/.test(t)) return { tipo: 'agua', color: sabor(d, '#cde79c') };
  if (/agua/.test(t) && !/jarra|jugo/.test(t)) return { tipo: 'agua' };
  if (/soda/.test(t)) return { tipo: 'soda', color: sabor(d, '#f08396') };
  if (/hit/.test(t)) return { tipo: 'cajita', color: sabor(d, '#f7a650') };

  if (/jarra/.test(t)) {
    const s = sabor(t + ' ' + d, '#f7b552');
    return { tipo: 'jarra', color: leche ? aclarar(s) : s };
  }

  if (/limonada|jugo|batido/.test(t)) {
    const s = sabor(t + ' ' + d, '#cde79c');
    return { tipo: 'vaso', color: leche ? aclarar(s) : s };
  }

  // Platos con nombre propio
  if (/filete|pechuga|punta anca|churrasco|lomo/.test(t))
    return { tipo: 'filete', color: /pechuga|pollo/.test(t) ? '#e9b97c' : '#8a4a32' };

  if (/montaner|bandeja|sobrada/.test(t)) return { tipo: 'bandeja' };
  if (/bendito|maduro|patacon/.test(t + ' ' + d.slice(0, 20))) return { tipo: 'maduro' };
  if (/tortilla|nea|burrito|wrap/.test(t)) return { tipo: 'tortilla' };
  if (/pecado|mazorc|maiz tierno/.test(t + ' ' + d.slice(0, 15))) return { tipo: 'mazorcada' };

  // Adiciones (se reconocen por su nombre)
  if (/alita/.test(t)) return { tipo: 'alas' };
  if (/costilla/.test(t) && !/chimbita/.test(t)) return { tipo: 'costilla' };
  if (/chicharron/.test(t) && !/chimbita/.test(t)) return { tipo: 'chicharron' };
  if (/chorizo/.test(t) && !/chimbita/.test(t)) return { tipo: 'chorizo' };
  if (/^salchicha/.test(t)) return { tipo: 'salchicha' };
  if (/tocineta/.test(t) && !/chimbita/.test(t)) return { tipo: 'tocineta' };
  if (/^queso/.test(t)) return { tipo: 'queso' };
  if (/huevo/.test(t)) return { tipo: 'huevos' };
  if (/guacamole/.test(t)) return { tipo: 'tazon', color: '#9cc76a', color2: '#6f9c45' };
  if (/pico de gallo/.test(t)) return { tipo: 'tazon', color: '#ef7a63', color2: '#9cc76a' };
  if (/maicito|maiz/.test(t)) return { tipo: 'tazon', color: '#f7cf55', color2: '#f2b93a' };
  if (/nugget/.test(t) && !/chimbita/.test(t)) return { tipo: 'nuggets' };
  if (/^papa/.test(t)) return { tipo: 'papas' };
  if (/^pollo/.test(t)) return { tipo: 'pollo' };
  if (/^carne/.test(t)) return { tipo: 'carne' };

  // Por categoría
  if (/hambur/.test(c)) return { tipo: 'hamburguesa' };
  if (/perro/.test(c)) return { tipo: 'perro' };
  if (/salchi/.test(c)) return { tipo: 'salchipapa' };
  if (/ala/.test(c)) return { tipo: 'combo-alas' };
  if (/sandw|sandu/.test(c)) return { tipo: 'sandwich' };
  if (/plancha|parrill|asad/.test(c)) return { tipo: 'filete', color: '#8a4a32' };
  if (/bebid/.test(c)) return { tipo: 'vaso', color: sabor(t + ' ' + d, '#f7b552') };

  // Por lo que dice la descripción
  if (/hambur/.test(t + d)) return { tipo: 'hamburguesa' };
  if (/salchicha americana|perro/.test(d)) return { tipo: 'perro' };
  if (/papa.*salchicha|salchipapa/.test(d)) return { tipo: 'salchipapa' };
  if (/alita/.test(d)) return { tipo: 'combo-alas' };
  return { tipo: 'bandeja' };
}

// ---------- Dibujos (viewBox 120 × 120) ----------
const C = {
  pan: '#eaa457',
  panClaro: '#f3bd70',
  sesamo: '#fff4dc',
  carne: '#7b4a34',
  queso: '#ffd35a',
  lechuga: '#8fca6c',
  tomate: '#ef6f5e',
  salchicha: '#d8674a',
  salchichaClaro: '#ea8d6d',
  papa: '#ffd36b',
  papaOscura: '#eeb441',
  rojo: '#e9564a',
  mostaza: '#f6c43c',
  mayo: '#fff6df',
  plato: '#ffffff',
  platoBorde: '#e9e3dc',
  vidrio: '#e8f4f8',
  borde: 'rgb(60 40 30 / 18%)',
  verde: '#7fb85a',
  alita: '#c96a31',
  alitaBrillo: '#e48a48',
};

const Sombra = ({ y = 100, rx = 40 }: { y?: number; rx?: number }) => (
  <ellipse cx="60" cy={y} rx={rx} ry="5.5" fill="rgb(40 25 15 / 14%)" />
);

const Plato = () => (
  <>
    <Sombra y={96} rx={48} />
    <ellipse cx="60" cy="78" rx="50" ry="20" fill={C.platoBorde} />
    <ellipse cx="60" cy="76" rx="44" ry="16" fill={C.plato} />
  </>
);

const Papas = ({ x, y, n = 6, g = 0 }: { x: number; y: number; n?: number; g?: number }) => (
  <g>
    {Array.from({ length: n }, (_, i) => {
      const a = (i - (n - 1) / 2) * 9 + g;

      return (
        <rect
          key={i}
          x={x + i * 5 - n * 2.5}
          y={y - 26 + (i % 2) * 5}
          width="6"
          height="30"
          rx="2"
          fill={i % 3 ? C.papa : C.papaOscura}
          stroke={C.borde}
          strokeWidth=".8"
          transform={`rotate(${a} ${x + i * 5 - n * 2.5 + 3} ${y})`}
        />
      );
    })}
  </g>
);

const Huevito = ({ x, y }: { x: number; y: number }) => (
  <g>
    <ellipse cx={x} cy={y} rx="5" ry="4" fill="#fffaf0" stroke={C.borde} strokeWidth=".6" />
    <circle cx={x + 0.5} cy={y} r="2" fill="#f7c33c" />
  </g>
);

const Zigzag = ({
  y,
  color,
  x1 = 20,
  x2 = 100,
  alto = 5,
  w = 3,
}: {
  y: number;
  color: string;
  x1?: number;
  x2?: number;
  alto?: number;
  w?: number;
}) => {
  let d = `M${x1} ${y}`;
  for (let x = x1 + 6, i = 0; x <= x2; x += 6, i++) d += ` L${x} ${y + (i % 2 ? 0 : -alto)}`;

  return (
    <path
      d={d}
      stroke={color}
      strokeWidth={w}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
};

const Alita = ({ x, y, r = 0, s = 1 }: { x: number; y: number; r?: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
    <rect x="10" y="-3" width="12" height="6" rx="3" fill="#f4e6d2" />
    <circle cx="23" cy="-3.5" r="3.4" fill="#f4e6d2" />
    <circle cx="23" cy="3.5" r="3.4" fill="#f4e6d2" />
    <ellipse cx="0" cy="0" rx="15" ry="11" fill={C.alita} />
    <ellipse cx="-4" cy="-4" rx="7" ry="3.5" fill={C.alitaBrillo} opacity=".8" />
    <circle cx="4" cy="3" r="1.3" fill="#8f3e17" />
    <circle cx="-6" cy="4" r="1.1" fill="#8f3e17" />
  </g>
);

const Vaso = ({ color, x = 60, alto = 1 }: { color: string; x?: number; alto?: number }) => (
  <g transform={`translate(${x - 60} 0)`}>
    <path
      d={`M40 ${36 / alto} H80 L75 96 Q74 100 70 100 H50 Q46 100 45 96 Z`}
      fill={C.vidrio}
      stroke={C.borde}
      strokeWidth="1"
    />
    <path d="M42.5 50 H77.5 L74 95 Q73.5 97 70 97 H50 Q46.5 97 46 95 Z" fill={color} />
    <rect
      x="50"
      y="56"
      width="9"
      height="9"
      rx="2"
      fill="#fff"
      opacity=".55"
      transform="rotate(12 54 60)"
    />
    <rect
      x="62"
      y="66"
      width="8"
      height="8"
      rx="2"
      fill="#fff"
      opacity=".45"
      transform="rotate(-10 66 70)"
    />
    <path d="M46 52 L49 92" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".5" />
  </g>
);

const DIBUJOS: Record<TipoComida, (e: Eleccion) => ReactNode> = {
  hamburguesa: () => (
    <>
      <Sombra />
      <rect x="22" y="80" width="76" height="15" rx="7.5" fill={C.pan} />
      <rect x="17" y="68" width="86" height="15" rx="7.5" fill={C.carne} />
      <path
        d="M19 66 H101 L97 74 L89 68 L79 76 L69 68 L57 76 L47 68 L37 75 L28 68 Z"
        fill={C.queso}
      />
      <path d="M16 64 q6 -7 12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0 v4 H16z" fill={C.lechuga} />
      <rect x="23" y="56" width="74" height="8" rx="4" fill={C.tomate} />
      <path d="M19 58 C19 26 101 26 101 58 Z" fill={C.panClaro} />
      <path
        d="M30 46 C36 36 50 32 58 32"
        stroke="#fff"
        strokeWidth="4"
        strokeLinecap="round"
        opacity=".35"
        fill="none"
      />
      {[
        [44, 40],
        [58, 36],
        [72, 40],
        [52, 47],
        [66, 47],
        [80, 47],
        [38, 50],
      ].map(([x, y], i) => (
        <ellipse
          key={i}
          cx={x}
          cy={y}
          rx="2.6"
          ry="1.5"
          fill={C.sesamo}
          transform={`rotate(${i * 25} ${x} ${y})`}
        />
      ))}
    </>
  ),
  perro: () => (
    <>
      <Sombra rx={48} />
      <rect x="14" y="50" width="92" height="22" rx="11" fill={C.panClaro} />
      <rect x="6" y="56" width="108" height="16" rx="8" fill={C.salchicha} />
      <path d="M12 60 H108" stroke={C.salchichaClaro} strokeWidth="3" strokeLinecap="round" />
      <rect x="12" y="66" width="96" height="26" rx="13" fill={C.pan} />
      {[22, 34, 47, 60, 73, 86, 98].map((x, i) => (
        <rect
          key={x}
          x={x}
          y={46 + (i % 2) * 2}
          width="2.4"
          height="9"
          rx="1"
          fill={C.papa}
          transform={`rotate(${i % 2 ? 30 : -25} ${x} 52)`}
        />
      ))}
      <Zigzag y={58} color={C.rojo} x1={16} x2={104} />
      <Zigzag y={63} color={C.mostaza} x1={19} x2={101} alto={4} w={2.5} />
      <Zigzag y={53} color={C.mayo} x1={24} x2={96} alto={3} w={2} />
    </>
  ),
  salchipapa: () => (
    <>
      <Sombra rx={44} />
      <Papas x={38} y={62} n={5} g={-10} />
      <Papas x={82} y={62} n={5} g={10} />
      {[
        [40, 52],
        [54, 48],
        [68, 50],
        [82, 54],
        [47, 60],
        [74, 60],
      ].map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="7" fill={C.salchicha} />
          <circle cx={x} cy={y} r="4.5" fill={C.salchichaClaro} />
        </g>
      ))}
      <Huevito x={60} y={58} />
      <Huevito x={88} y={46} />
      <Zigzag y={56} color={C.rojo} x1={30} x2={92} alto={6} w={2.5} />
      <Zigzag y={50} color={C.mostaza} x1={36} x2={86} alto={5} w={2.2} />
      <path d="M16 62 H104 L95 95 Q94 99 89 99 H31 Q26 99 25 95 Z" fill="#f0816d" />
      <path d="M16 62 H104 L102 69 H18 Z" fill="#fff" opacity=".85" />
      {[34, 50, 66, 82].map((x) => (
        <rect key={x} x={x} y="69" width="8" height="30" fill="#fff" opacity=".22" />
      ))}
    </>
  ),
  papas: () => (
    <>
      <Sombra rx={30} />
      <Papas x={60} y={60} n={8} />
      <path d="M30 56 H90 L84 98 Q83 101 79 101 H41 Q37 101 36 98 Z" fill="#e9564a" />
      <path d="M30 56 Q60 72 90 56" fill="#d94539" />
      <circle cx="60" cy="82" r="8" fill="#fff" opacity=".9" />
      <path d="M56 82 h8 M60 78 v8" stroke="#e9564a" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  alas: () => (
    <>
      <Sombra rx={42} />
      <Alita x={42} y={78} r={-15} />
      <Alita x={74} y={82} r={20} />
      <Alita x={58} y={58} r={-40} s={0.95} />
    </>
  ),
  'combo-alas': () => (
    <>
      <Sombra rx={46} />
      <Papas x={84} y={64} n={6} g={8} />
      <path d="M66 60 H106 L101 92 Q100 96 96 96 H76 Q72 96 71 92 Z" fill="#f0816d" />
      <Alita x={34} y={80} r={-10} />
      <Alita x={46} y={60} r={-35} s={0.9} />
      <Alita x={62} y={86} r={15} s={0.9} />
      <ellipse cx="22" cy="56" rx="9" ry="6" fill="#fff" />
      <ellipse cx="22" cy="55" rx="7" ry="4" fill="#f3c03e" />
    </>
  ),
  sandwich: () => {
    // Corte triangular visto de frente: vértice arriba, base abajo; las capas se ven en el corte.
    const ancho = (y: number, by: number, mitad: number) => ((y - 20) / (by - 20)) * mitad;

    const banda = (
      ax: number,
      by: number,
      mitad: number,
      y1: number,
      y2: number,
      color: string,
      k: number,
    ) => (
      <path
        key={k}
        d={`M${ax - ancho(y1, by, mitad)} ${y1} H${ax + ancho(y1, by, mitad)} L${ax + ancho(y2, by, mitad)} ${y2} H${ax - ancho(y2, by, mitad)} Z`}
        fill={color}
      />
    );

    const corte = (ax: number, by: number, mitad: number) => {
      const capas: [number, number, string][] = [
        [20, 52, '#fbe6bd'],
        [52, 58, C.tomate],
        [58, 64, C.queso],
        [64, 71, '#f2a3a0'],
        [71, 77, C.lechuga],
        [77, by, '#fbe6bd'],
      ];

      return (
        <g>
          <path
            d={`M${ax} 14 L${ax + mitad + 6} ${by + 4} H${ax - mitad - 6} Z`}
            fill={C.pan}
            strokeLinejoin="round"
            stroke={C.pan}
            strokeWidth="3"
          />
          {capas.map(([y1, y2, col], i) => banda(ax, by, mitad, y1, y2, col, i))}
        </g>
      );
    };

    return (
      <>
        <Sombra rx={44} />
        <g transform="translate(16 10) rotate(10 60 60)" opacity=".9">
          {corte(60, 88, 26)}
        </g>
        <g transform="translate(-10 4)">{corte(60, 92, 30)}</g>
      </>
    );
  },
  filete: (e) => (
    <>
      <Plato />
      <path d="M26 74 C24 60 44 54 60 60 C74 52 90 60 86 74 C84 86 34 88 26 74 Z" fill={e.color} />
      {[0, 1, 2, 3].map((i) => (
        <path
          key={i}
          d={`M${38 + i * 12} 62 L${32 + i * 12} 80`}
          stroke="#000"
          strokeOpacity=".22"
          strokeWidth="3"
          strokeLinecap="round"
        />
      ))}
      <Papas x={92} y={76} n={4} g={50} />
      <circle cx="30" cy="70" r="6" fill={C.verde} />
      <circle cx="36" cy="64" r="5" fill={C.lechuga} />
      <circle cx="26" cy="64" r="4" fill={C.tomate} />
      <path
        d="M48 66 q6 -4 12 0 t12 0"
        stroke={C.verde}
        strokeWidth="2.5"
        fill="none"
        strokeLinecap="round"
      />
    </>
  ),
  bandeja: () => (
    <>
      <Plato />
      <circle cx="38" cy="72" r="13" fill="#f3dc9a" />
      <circle cx="38" cy="72" r="13" fill="none" stroke="#e3c06d" strokeWidth="1.5" />
      <path d="M56 64 h26 v8 l-4 4 l-4 -4 l-4 4 l-4 -4 l-4 4 l-4 -4 l-2 2 z" fill="#b6683a" />
      <rect x="56" y="60" width="26" height="6" rx="2" fill="#e9b07a" />
      <path d="M62 80 c-6 -8 4 -14 12 -10 c10 -2 14 8 6 12 c-4 6 -16 4 -18 -2z" fill="#fffaf0" />
      <circle cx="70" cy="78" r="4.6" fill="#f7b928" />
      <Papas x={92} y={76} n={4} g={40} />
    </>
  ),
  maduro: () => (
    <>
      <Plato />
      {[
        [42, 70, -20],
        [60, 66, 0],
        [78, 70, 20],
      ].map(([x, y, r], i) => (
        <g key={i} transform={`rotate(${r} ${x} ${y})`}>
          <ellipse cx={x} cy={y} rx="9" ry="17" fill="#f2a243" />
          <ellipse cx={x} cy={y} rx="5" ry="12" fill="#f7c268" />
        </g>
      ))}
      {[
        [48, 82],
        [58, 84],
        [68, 82],
        [62, 78],
        [52, 79],
      ].map(([x, y], i) => (
        <path
          key={i}
          d={`M${x} ${y} q4 -3 8 0`}
          stroke={i % 2 ? '#a5653d' : '#e4b46e'}
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
      ))}
      <Zigzag y={62} color={C.rojo} x1={36} x2={84} alto={4} w={2} />
    </>
  ),
  tortilla: () => (
    <>
      <Sombra rx={42} />
      <g transform="rotate(-18 60 70)">
        <rect x="18" y="52" width="84" height="34" rx="17" fill="#f4d9a3" />
        <path
          d="M30 56 q10 14 0 28 M50 54 q10 16 0 32 M70 54 q10 16 0 32"
          stroke="#e3bd7a"
          strokeWidth="2"
          fill="none"
        />
        <ellipse cx="96" cy="69" rx="10" ry="17" fill="#f0d095" />
        <ellipse cx="96" cy="69" rx="7" ry="13" fill="#c97c4d" />
        <circle cx="94" cy="63" r="2.5" fill={C.queso} />
        <circle cx="98" cy="72" r="2.5" fill={C.lechuga} />
        <circle cx="93" cy="75" r="2" fill={C.tomate} />
      </g>
    </>
  ),
  mazorcada: () => (
    <>
      <Sombra rx={42} />
      {Array.from({ length: 14 }, (_, i) => (
        <circle
          key={i}
          cx={30 + (i % 7) * 10}
          cy={52 + Math.floor(i / 7) * 7}
          r="4.2"
          fill={i % 3 ? '#f7cf55' : '#f2b93a'}
        />
      ))}
      {[
        [40, 46],
        [62, 44],
        [80, 48],
      ].map(([x, y], i) => (
        <path
          key={i}
          d={`M${x} ${y} q5 -4 10 0`}
          stroke="#e4b46e"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
      ))}
      <Zigzag y={50} color={C.mayo} x1={28} x2={92} alto={5} w={2.5} />
      <path d="M18 60 H102 Q100 92 74 98 H46 Q20 92 18 60 Z" fill="#f2d7b2" />
      <path d="M18 60 H102 Q101 66 99 70 H21 Q19 66 18 60 Z" fill="#e7c08d" />
    </>
  ),
  gaseosa: (e) => (
    <>
      <Sombra rx={20} />
      <path
        d="M52 18 h16 v10 q0 8 7 16 q5 6 5 16 v34 q0 6 -6 6 h-28 q-6 0 -6 -6 v-34 q0 -10 5 -16 q7 -8 7 -16 z"
        fill={e.color}
      />
      <rect x="51" y="12" width="18" height="8" rx="2" fill={e.color2} />
      <rect x="40" y="62" width="40" height="22" fill={e.color2} />
      <path
        d="M44 73 q8 -8 16 0 t16 0"
        stroke="#fff"
        strokeWidth="2.5"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M47 46 q-2 4 -2 10 v36"
        stroke="#fff"
        strokeWidth="3.5"
        strokeLinecap="round"
        fill="none"
        opacity=".35"
      />
    </>
  ),
  cerveza: () => (
    <>
      <Sombra rx={20} />
      <path
        d="M54 14 h12 v14 q0 8 6 14 q6 6 6 16 v38 q0 6 -6 6 h-24 q-6 0 -6 -6 v-38 q0 -10 6 -16 q6 -6 6 -14 z"
        fill="#9a5b22"
      />
      <rect x="53" y="10" width="14" height="6" rx="2" fill="#f1c84a" />
      <path d="M42 62 h36 v24 h-36z" fill="#f6e4b8" />
      <circle cx="60" cy="74" r="7" fill="#e9564a" />
      <path d="M42 62 h36" stroke="#d9b45a" strokeWidth="2" />
      <path
        d="M47 48 q-3 4 -3 10 v36"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
        opacity=".3"
      />
    </>
  ),
  michelada: () => (
    <>
      <Sombra rx={28} />
      <path
        d="M34 30 H86 L80 96 Q79 100 74 100 H46 Q41 100 40 96 Z"
        fill={C.vidrio}
        stroke={C.borde}
      />
      <path d="M36.5 44 H83.5 L78.5 95 Q78 97 74 97 H46 Q42 97 41.5 95 Z" fill="#f0a63a" />
      <path d="M36.5 44 H83.5 L83 52 H37 Z" fill="#fff6e0" />
      <path d="M34 30 H86 L85.4 36 H34.6 Z" fill="#fff" stroke="#e6e0d6" />
      {[38, 44, 50, 56, 62, 68, 74, 80].map((x) => (
        <circle key={x} cx={x} cy="33" r="1.4" fill="#d9d2c6" />
      ))}
      <path
        d="M78 22 a14 14 0 0 1 14 14 h-14 z"
        fill="#9fd06a"
        stroke="#6fa443"
        strokeWidth="1.5"
      />
      {[50, 60, 68, 56].map((x, i) => (
        <circle key={i} cx={x} cy={62 + i * 8} r="1.6" fill="#fff" opacity=".7" />
      ))}
    </>
  ),
  agua: (e) => (
    <>
      <Sombra rx={20} />
      <path
        d="M52 20 h16 v6 q10 6 10 16 v52 q0 6 -6 6 h-24 q-6 0 -6 -6 v-52 q0 -10 10 -16 z"
        fill="#d6edf7"
        stroke="#a9d3e6"
        strokeWidth="1.2"
      />
      <path
        d="M44 56 h32 v38 q0 4 -4 4 h-24 q-4 0 -4 -4 z"
        fill={e.color ?? '#bfe2f2'}
        opacity=".8"
      />
      <rect x="51" y="12" width="18" height="9" rx="2" fill={e.color ? '#7fb85a' : '#3f8fc9'} />
      <rect x="42" y="62" width="36" height="16" fill="#fff" opacity=".85" />
      <path
        d="M52 70 q4 -6 8 0 q4 6 8 0"
        stroke="#3f8fc9"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M48 40 v50" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".6" />
    </>
  ),
  vaso: (e) => (
    <>
      <Sombra rx={26} />
      <path d="M68 16 L60 70" stroke="#f08396" strokeWidth="4" strokeLinecap="round" />
      <Vaso color={e.color ?? '#f7b552'} />
      <path d="M76 36 a12 12 0 1 1 14 -10" fill="#cde79c" stroke="#8fbf4d" strokeWidth="2" />
      <path d="M80 34 l8 -10" stroke="#8fbf4d" strokeWidth="1.5" />
    </>
  ),
  jarra: (e) => (
    <>
      <Sombra rx={34} />
      <path
        d="M84 44 q16 0 16 18 t-16 18"
        stroke="#c9dde4"
        strokeWidth="7"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M30 26 H84 L82 94 Q82 100 76 100 H38 Q32 100 32 94 L30 34 L22 30 Z"
        fill={C.vidrio}
        stroke={C.borde}
      />
      <path d="M32 44 H83 L81.5 93 Q81.5 97 76 97 H38 Q34.5 97 34.5 93 Z" fill={e.color} />
      {[
        [44, 54],
        [62, 60],
        [52, 74],
        [70, 80],
      ].map(([x, y], i) => (
        <rect
          key={i}
          x={x}
          y={y}
          width="9"
          height="9"
          rx="2"
          fill="#fff"
          opacity=".45"
          transform={`rotate(${i * 15} ${x + 4} ${y + 4})`}
        />
      ))}
      <path d="M38 34 v56" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".55" />
    </>
  ),
  soda: (e) => (
    <>
      <Sombra rx={22} />
      <path d="M64 10 L58 60" stroke="#7fb85a" strokeWidth="4" strokeLinecap="round" />
      <path
        d="M42 24 H78 L74 98 Q74 101 70 101 H50 Q46 101 46 98 Z"
        fill={C.vidrio}
        stroke={C.borde}
      />
      <path d="M44 40 H76 L74.6 70 H45.4 Z" fill="#f4fbff" />
      <path
        d="M45.4 70 H74.6 L73.6 97 Q73.5 98.5 70 98.5 H50 Q46.5 98.5 46.4 97 Z"
        fill={e.color}
      />
      {[
        [52, 48],
        [66, 54],
        [58, 62],
        [62, 44],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="2" fill={e.color} opacity=".55" />
      ))}
      <circle cx="74" cy="24" r="7" fill="#e9455a" />
      <path d="M74 17 q2 -6 6 -7" stroke="#6f9c45" strokeWidth="1.6" fill="none" />
    </>
  ),
  cajita: (e) => (
    <>
      <Sombra rx={24} />
      <path d="M40 30 L60 22 L80 30 V98 H40 Z" fill="#fff8ec" stroke={C.borde} />
      <path d="M40 30 L60 22 L80 30 L60 38 Z" fill="#f1e6d4" />
      <path d="M40 58 H80 V98 H40 Z" fill={e.color} />
      <circle cx="60" cy="74" r="11" fill="#fff" opacity=".8" />
      <circle cx="60" cy="74" r="7" fill={e.color} />
      <path d="M70 26 L76 8" stroke="#6aa6d8" strokeWidth="3" strokeLinecap="round" />
      <text
        x="60"
        y="52"
        textAnchor="middle"
        fontSize="11"
        fontWeight="800"
        fill="#4a5ac2"
        fontFamily="system-ui"
      >
        JUGO
      </text>
    </>
  ),
  queso: () => (
    <>
      <Sombra rx={40} />
      <path d="M18 74 L84 40 L104 64 V90 H18 Z" fill="#ffd35a" />
      <path d="M18 74 L84 40 L104 64 Z" fill="#ffe28a" />
      <path d="M18 74 H104 V90 H18 Z" fill="#f6c13f" />
      {[
        [36, 82, 4],
        [60, 84, 3],
        [86, 80, 5],
        [72, 62, 3],
        [52, 68, 2.5],
      ].map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill="#eaa92a" />
      ))}
    </>
  ),
  huevos: () => (
    <>
      <Plato />
      {[
        [44, 70],
        [62, 66],
        [78, 72],
        [56, 80],
        [72, 84],
        [40, 82],
      ].map(([x, y], i) => (
        <g key={i}>
          <ellipse cx={x} cy={y} rx="9" ry="7" fill="#fff9ef" stroke={C.borde} />
          <circle cx={x + 1} cy={y} r="3.8" fill="#f7b928" />
        </g>
      ))}
    </>
  ),
  chorizo: () => (
    <>
      <Sombra rx={44} />
      {[
        [38, 64, -15],
        [76, 70, 18],
      ].map(([x, y, r], i) => (
        <g key={i} transform={`rotate(${r} ${x} ${y})`}>
          <rect x={x - 24} y={y - 11} width="48" height="22" rx="11" fill="#b6452e" />
          <path
            d={`M${x - 16} ${y - 5} H${x + 14}`}
            stroke="#d9694a"
            strokeWidth="3"
            strokeLinecap="round"
          />
          {[-10, 0, 10].map((d) => (
            <circle key={d} cx={x + d} cy={y + 4} r="1.6" fill="#f0c4a8" />
          ))}
        </g>
      ))}
      <path
        d="M58 60 q4 6 0 12"
        stroke="#8e3220"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
    </>
  ),
  salchicha: () => (
    <>
      <Sombra rx={44} />
      <rect
        x="12"
        y="52"
        width="96"
        height="24"
        rx="12"
        fill={C.salchicha}
        transform="rotate(-8 60 64)"
      />
      <path
        d="M22 60 H96"
        stroke={C.salchichaClaro}
        strokeWidth="4"
        strokeLinecap="round"
        transform="rotate(-8 60 64)"
      />
      {[34, 52, 70, 88].map((x) => (
        <path
          key={x}
          d={`M${x} 56 l4 14`}
          stroke="#b24e34"
          strokeWidth="2"
          strokeLinecap="round"
          transform="rotate(-8 60 64)"
        />
      ))}
    </>
  ),
  tocineta: () => (
    <>
      <Sombra rx={44} />
      {[46, 62, 78].map((y, i) => (
        <g key={y} transform={`translate(0 ${y - 62})`}>
          <path
            d="M14 62 q10 -10 20 0 t20 0 t20 0 t20 0 t12 0 v10 q-6 -8 -12 0 t-20 0 t-20 0 t-20 0 t-20 0 z"
            fill={i % 2 ? '#c55640' : '#d4644a'}
          />
          <path
            d="M18 64 q8 -7 16 0 t20 0 t20 0 t20 0"
            stroke="#f7c6a8"
            strokeWidth="2.5"
            fill="none"
          />
        </g>
      ))}
    </>
  ),
  chicharron: () => (
    <>
      <Sombra rx={44} />
      {[
        [20, 54],
        [62, 50],
        [40, 72],
      ].map(([x, y], i) => (
        <g key={i}>
          <path d={`M${x} ${y + 6} h36 v14 h-36z`} fill="#eebd86" />
          <path d={`M${x} ${y + 4} q6 -8 12 0 t12 0 t12 0 v6 h-36z`} fill="#a85a2a" />
          <rect x={x} y={y + 18} width="36" height="5" fill="#c97a42" />
        </g>
      ))}
    </>
  ),
  costilla: () => (
    <>
      <Plato />
      <path d="M24 64 Q60 50 96 64 L92 84 Q60 74 28 84 Z" fill="#8e3e25" />
      <path d="M28 66 Q60 54 92 66" stroke="#c4562f" strokeWidth="4" fill="none" opacity=".8" />
      {[34, 48, 62, 76, 88].map((x) => (
        <g key={x}>
          <rect x={x - 2.5} y="80" width="5" height="12" rx="2" fill="#f4e6d2" />
          <circle cx={x} cy="92" r="3.5" fill="#f4e6d2" />
        </g>
      ))}
    </>
  ),
  carne: () => (
    <>
      <Plato />
      <path d="M28 74 C24 58 48 52 62 58 C76 50 96 60 90 76 C86 88 36 90 28 74 Z" fill="#7d4430" />
      {[0, 1, 2, 3].map((i) => (
        <path
          key={i}
          d={`M${40 + i * 12} 62 L${34 + i * 12} 82`}
          stroke="#000"
          strokeOpacity=".25"
          strokeWidth="3"
          strokeLinecap="round"
        />
      ))}
      <path
        d="M40 60 q8 -4 16 -2"
        stroke="#fff"
        strokeWidth="2.5"
        strokeLinecap="round"
        fill="none"
        opacity=".35"
      />
    </>
  ),
  pollo: () => (
    <>
      <Sombra rx={40} />
      <g transform="rotate(-30 60 66)">
        <rect x="62" y="60" width="34" height="9" rx="4.5" fill="#f4e6d2" />
        <circle cx="96" cy="60" r="5.5" fill="#f4e6d2" />
        <circle cx="96" cy="70" r="5.5" fill="#f4e6d2" />
        <path
          d="M24 64 C24 44 56 40 68 58 C72 64 72 66 68 72 C56 90 24 84 24 64 Z"
          fill="#d88b3f"
        />
        <path
          d="M32 56 q10 -8 22 -4"
          stroke="#f3b66c"
          strokeWidth="4"
          strokeLinecap="round"
          fill="none"
        />
      </g>
    </>
  ),
  tazon: (e) => (
    <>
      <Sombra rx={40} />
      <ellipse cx="60" cy="58" rx="40" ry="12" fill={e.color} />
      {Array.from({ length: 10 }, (_, i) => (
        <circle key={i} cx={30 + ((i * 37) % 62)} cy={53 + ((i * 7) % 10)} r="3" fill={e.color2} />
      ))}
      <path d="M20 58 Q22 96 60 98 Q98 96 100 58 Q80 70 60 70 Q40 70 20 58 Z" fill="#f6efe6" />
      <path d="M20 58 Q22 96 60 98 Q98 96 100 58" stroke="#e3d8cb" strokeWidth="2" fill="none" />
      <path
        d="M30 74 q30 16 60 0"
        stroke="#9ec0e6"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
    </>
  ),
  nuggets: () => (
    <>
      <Plato />
      {[
        [42, 68, 0],
        [62, 64, 20],
        [80, 72, -15],
        [52, 82, 10],
        [72, 84, 30],
      ].map(([x, y, r], i) => (
        <g key={i} transform={`rotate(${r} ${x} ${y})`}>
          <path
            d={`M${x - 11} ${y} q0 -9 11 -8 q11 -2 12 8 q0 9 -12 8 q-11 1 -11 -8z`}
            fill="#e3a14a"
          />
          <circle cx={x - 3} cy={y - 2} r="1.2" fill="#b8742b" />
          <circle cx={x + 4} cy={y + 2} r="1.2" fill="#b8742b" />
        </g>
      ))}
      <ellipse cx="30" cy="80" rx="8" ry="5" fill="#fff" />
      <ellipse cx="30" cy="79" rx="6" ry="3.4" fill={C.rojo} />
    </>
  ),
};

/** Dibujo de la comida, del tamaño que le den. */
export default function Comida({
  e,
  size = 80,
  className = '',
}: {
  e: Eleccion;
  size?: number | string;
  className?: string;
}) {
  return (
    <svg
      className={`comida ${className}`}
      viewBox="0 0 120 120"
      width={size}
      height={size}
      aria-hidden="true"
    >
      {DIBUJOS[e.tipo](e)}
    </svg>
  );
}

/** El dibujo suelto (sin <svg>), para meterlo dentro de otra ilustración. */
export const dibujoComida = (e: Eleccion) => DIBUJOS[e.tipo](e);
