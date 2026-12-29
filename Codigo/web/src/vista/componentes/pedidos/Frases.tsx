import type { Personalizacion } from '../../../modelo/api/types';
import { frasesDe } from '../../../modelo/reglas/personalizar';

/** "Sabor: BBQ · + Tocineta · Sin cebolla" en chips pequeños (carrito, cocina, caja, mis pedidos). */
export default function Frases({ c, grande }: { c?: Personalizacion | null; grande?: boolean }) {
  const fs = frasesDe(c);
  if (!fs.length) return null;

  return (
    <ul className={`frases ${grande ? 'grande' : ''}`} aria-label="Cambios del producto">
      {fs.map((f) => (
        <li key={f.texto} className={`frase-${f.tipo}`}>
          {f.texto}
        </li>
      ))}
    </ul>
  );
}
