import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { Estado } from '../../../modelo/api/types';
import { categoria } from '../../../modelo/reglas/categoria';
import { ESTADO } from '../../../modelo/reglas/format';
import Icono, { type NombreIcono } from './Icono';
import Comida, { elegirComida } from '../tienda/Comida';
import Pato from './Pato';
import { bloquearScroll } from '../../../controlador/navegador/bloqueoScroll';
import { useCerrarConAtras } from '../../../controlador/navegador/atras';

/** Campo de contraseña con botón para verla u ocultarla. */
export function Clave({
  valor,
  cambiar,
  nueva,
  id,
}: {
  valor: string;
  cambiar: (v: string) => void;
  nueva: boolean;
  id?: string;
}) {
  const [ver, setVer] = useState(false);

  return (
    <div className="clave">
      <input
        id={id}
        type={ver ? 'text' : 'password'}
        value={valor}
        onChange={(e) => cambiar(e.target.value)}
        required
        minLength={nueva ? 8 : 1}
        autoComplete={nueva ? 'new-password' : 'current-password'}
      />
      <button
        type="button"
        className="btn-icono"
        onClick={() => setVer(!ver)}
        aria-label={ver ? 'Ocultar contraseña' : 'Ver contraseña'}
        title={ver ? 'Ocultar' : 'Ver'}
      >
        <Icono n={ver ? 'ojo_no' : 'ojo'} size={18} />
      </button>
    </div>
  );
}

/** Contraseña nueva + confirmación. Devuelve si coinciden con clavesListas(). */
export const clavesListas = (clave: string, repetir: string) =>
  clave.length >= 8 && clave === repetir;

export function ClavesNuevas({
  clave,
  repetir,
  cambiar,
  cambiarRepetir,
  etiqueta = 'Contraseña',
  ayuda = 'Mínimo 8 caracteres.',
}: {
  clave: string;
  repetir: string;
  cambiar: (v: string) => void;
  cambiarRepetir: (v: string) => void;
  etiqueta?: string;
  ayuda?: string;
}) {
  const escrito = repetir.length > 0;
  const iguales = clave === repetir;

  return (
    <>
      <Campo label={etiqueta} ayuda={ayuda}>
        <Clave valor={clave} cambiar={cambiar} nueva />
      </Campo>
      <label className="campo">
        <span className="campo-label">Confirma la contraseña</span>
        <Clave valor={repetir} cambiar={cambiarRepetir} nueva />
        {escrito && (
          <span className={`coincide ${iguales ? 'si' : 'no'}`} role="status">
            <Icono n={iguales ? 'check' : 'cerrar'} size={14} />{' '}
            {iguales ? 'Las contraseñas coinciden' : 'Las contraseñas no coinciden'}
          </span>
        )}
      </label>
    </>
  );
}

/** Dinero en pesos: muestra puntos de miles mientras se escribe (100.000) y entrega solo los dígitos. */
export const miles = (digitos: string) => (digitos ? Number(digitos).toLocaleString('es-CO') : '');

export function CampoDinero({
  valor,
  cambiar,
  placeholder = '0',
  autoFocus,
}: {
  valor: string;
  cambiar: (digitos: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className="campo-dinero">
      <span aria-hidden>$</span>
      <input
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        value={miles(valor)}
        autoFocus={autoFocus}
        onChange={(e) =>
          cambiar(
            e.target.value
              .replace(/\D/g, '')
              .replace(/^0+(?=\d)/, '')
              .slice(0, 10),
          )
        }
      />
    </div>
  );
}

export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <div className="cargando" role="status">
      <span className="spinner" aria-hidden /> {texto}
    </div>
  );
}

export function Aviso({
  tipo = 'error',
  children,
}: {
  tipo?: 'error' | 'info' | 'ok';
  children: ReactNode;
}) {
  return (
    <div className={`aviso aviso-${tipo}`} role={tipo === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

export function Vacio({
  children,
  icono = 'cubiertos',
  pato,
}: {
  children: ReactNode;
  icono?: NombreIcono;
  pato?: boolean;
}) {
  return (
    <div className="vacio">
      {pato ? <Pato tam={92} /> : <Icono n={icono} size={30} />}
      {children}
    </div>
  );
}

export function EstadoBadge({ estado }: { estado: Estado }) {
  return <span className={`badge estado-${estado}`}>{ESTADO[estado]}</span>;
}

export function Campo({
  label,
  children,
  ayuda,
}: {
  label: string;
  children: ReactNode;
  ayuda?: string;
}) {
  return (
    <label className="campo">
      <span className="campo-label">{label}</span>
      {children}
      {ayuda && <span className="campo-ayuda">{ayuda}</span>}
    </label>
  );
}

export function Encabezado({
  titulo,
  sub,
  children,
}: {
  titulo: string;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="encabezado">
      <div>
        <h1>{titulo}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {children && <div className="encabezado-acciones">{children}</div>}
    </div>
  );
}

/** Ventana emergente: centrada en PC, hoja que sube desde abajo en el celular. Anima al entrar y al salir. */
export function Hoja({
  titulo,
  sub,
  icono,
  tono = 'marca',
  cerrar,
  children,
  pie,
  chica,
  ancha,
}: {
  titulo: string;
  sub?: ReactNode;
  icono?: NombreIcono;
  tono?: 'marca' | 'peligro' | 'ok' | 'coral';
  cerrar: () => void;
  children: ReactNode;
  pie?: ReactNode;
  chica?: boolean;
  ancha?: boolean;
}) {
  const [saliendo, setSaliendo] = useState(false);
  const fn = useRef(cerrar);
  fn.current = cerrar;

  const salir = useCallback(() => {
    setSaliendo(true);
    setTimeout(() => fn.current(), 200);
  }, []);
  useCerrarConAtras(salir);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') salir();
    };

    window.addEventListener('keydown', k);
    const soltar = bloquearScroll();

    return () => {
      window.removeEventListener('keydown', k);
      soltar();
    };
  }, [salir]);

  return createPortal(
    <div
      className={`hoja-fondo ${saliendo ? 'sale' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) salir();
      }}
    >
      <div
        className={`hoja ${chica ? 'hoja-chica' : ''} ${ancha ? 'hoja-ancha' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
      >
        <span className="hoja-asa" aria-hidden />
        <div className="hoja-cabeza">
          {icono && (
            <span className={`hoja-ico tono-ico-${tono}`}>
              <Icono n={icono} size={22} />
            </span>
          )}
          <div className="hoja-titulos">
            <h2>{titulo}</h2>
            {sub && <p className="muted">{sub}</p>}
          </div>
          <button className="btn-icono" onClick={salir} aria-label="Cerrar">
            <Icono n="cerrar" />
          </button>
        </div>
        <div className="hoja-cuerpo">{children}</div>
        {pie && <div className="hoja-pie">{pie}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Compatibilidad: las pantallas antiguas usan Modal. */
export function Modal({
  titulo,
  abierto,
  cerrar,
  children,
}: {
  titulo: string;
  abierto: boolean;
  cerrar: () => void;
  children: ReactNode;
}) {
  if (!abierto) return null;

  return (
    <Hoja titulo={titulo} cerrar={cerrar}>
      {children}
    </Hoja>
  );
}

/** Opción grande seleccionable (tipo de entrega, medio de pago…). */
export function Opcion({
  icono,
  titulo,
  desc,
  sel,
  onClick,
  tono,
  deshabilitada,
}: {
  icono: NombreIcono;
  titulo: string;
  desc?: string;
  sel: boolean;
  onClick: () => void;
  tono?: number;
  deshabilitada?: boolean;
}) {
  return (
    <button
      type="button"
      className={`opcion ${sel ? 'sel' : ''} ${tono != null ? 'tono-' + tono : ''}`}
      onClick={onClick}
      aria-pressed={sel}
      disabled={deshabilitada}
    >
      <span className="opcion-ico">
        <Icono n={icono} size={22} />
      </span>
      <span className="opcion-txt">
        <strong>{titulo}</strong>
        {desc && <small>{desc}</small>}
      </span>
      <span className="opcion-marca" aria-hidden>
        <Icono n="check" size={14} />
      </span>
    </button>
  );
}

/** Interruptor encendido/apagado. */
export function Interruptor({
  on,
  cambiar,
  label,
  deshabilitado,
}: {
  on: boolean;
  cambiar: (v: boolean) => void;
  label: string;
  deshabilitado?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className={`interruptor ${on ? 'on' : ''}`}
      disabled={deshabilitado}
      onClick={() => cambiar(!on)}
    >
      <span className="interruptor-pista">
        <span className="interruptor-bola" />
      </span>
      <span>{label}</span>
    </button>
  );
}

/** Seguimiento del pedido por pasos, con icono por paso. */
export function Seguimiento({
  pasos,
  actual,
}: {
  pasos: { clave: string; texto: string; icono: NombreIcono }[];
  actual: number;
}) {
  return (
    <ol
      className="seguimiento"
      style={
        {
          '--n': pasos.length,
          '--hecho': Math.max(0, actual) / Math.max(1, pasos.length - 1),
        } as CSSProperties
      }
    >
      {pasos.map((p, i) => (
        <li key={p.clave} className={i < actual ? 'hecho' : i === actual ? 'ahora' : ''}>
          <span className="seg-ico">
            <Icono n={i < actual ? 'check' : p.icono} size={18} />
          </span>
          <span className="seg-txt">{p.texto}</span>
        </li>
      ))}
    </ol>
  );
}

export function Contador({
  valor,
  cambiar,
  min = 0,
}: {
  valor: number;
  cambiar: (n: number) => void;
  min?: number;
}) {
  return (
    <div className="contador">
      <button
        type="button"
        onClick={() => cambiar(Math.max(min, valor - 1))}
        aria-label="Quitar uno"
      >
        <Icono n="menos" size={16} />
      </button>
      <span key={valor} aria-live="polite">
        {valor}
      </span>
      <button
        type="button"
        onClick={() => cambiar(Math.min(99, valor + 1))}
        aria-label="Agregar uno"
      >
        <Icono n="mas" size={16} />
      </button>
    </div>
  );
}

/** Foto del producto o, si no tiene, la ilustración pastel de su categoría. */
/** Foto del producto; si no tiene (o no carga), su ilustración según lo que es. */
export function Imagen({
  src,
  alt,
  cat,
  nombre,
  desc,
  className = '',
}: {
  src: string | null;
  alt: string;
  cat?: string | null;
  nombre?: string;
  desc?: string | null;
  tam?: number;
  className?: string;
}) {
  const [falla, setFalla] = useState(false);

  if (src && !falla)
    return (
      <img
        className={`img-producto ${className}`}
        src={src}
        alt={alt}
        loading="lazy"
        onError={() => setFalla(true)}
      />
    );

  const c = categoria(cat);

  return (
    <div
      className={`plato con-comida tono-${c.tono} ${className}`}
      role="img"
      aria-label={alt || undefined}
    >
      <Comida e={elegirComida(nombre ?? alt, cat, desc)} size="82%" />
    </div>
  );
}

/** Miniatura cuadrada para listas (carrito, pedido). */
export function Miniatura({
  src,
  cat,
  nombre,
  desc,
}: {
  src: string | null;
  cat?: string | null;
  nombre?: string;
  desc?: string | null;
}) {
  const [falla, setFalla] = useState(false);

  if (src && !falla)
    return <img className="miniatura" src={src} alt="" onError={() => setFalla(true)} />;

  const c = categoria(cat);

  return (
    <div className={`miniatura plato con-comida tono-${c.tono}`} aria-hidden>
      <Comida e={elegirComida(nombre ?? '', cat, desc)} size="92%" />
    </div>
  );
}
