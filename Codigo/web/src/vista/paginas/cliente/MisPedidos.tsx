import { useMemo, type CSSProperties } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { cuentas, publico, salon } from '../../../modelo/api/endpoints';
import type { Estado, Pedido } from '../../../modelo/api/types';
import { avisar } from '../../componentes/comunes/Avisos';
import Icono, { type NombreIcono } from '../../componentes/comunes/Icono';
import Frases from '../../componentes/pedidos/Frases';
import { Aviso, EstadoBadge, Seguimiento, Vacio } from '../../componentes/comunes/ui';
import {
  dinero,
  fecha,
  hace,
  hora,
  minutosDesde,
  PAGO,
  TIPO,
  numPedido,
} from '../../../modelo/reglas/format';
import { useAccion, useDatos } from '../../../controlador/hooks/hooks';
import { useCarrito } from '../../../controlador/estado/carrito';

const ACTIVOS: Estado[] = ['RECIBIDO', 'EN_PREPARACION', 'LISTO', 'EN_CAMINO'];

const ICONO: Record<Estado, NombreIcono> = {
  RECIBIDO: 'nota',
  EN_PREPARACION: 'fuego',
  LISTO: 'campana',
  EN_CAMINO: 'moto',
  ENTREGADO: 'check',
  CANCELADO: 'cerrar',
};

/** Un domicilio que sale ya pagado queda finalizado para el restaurante, pero el cliente todavía lo espera: lo ve "en camino" 45 min. */
const comoLoVeElCliente = (p: Pedido): Pedido => {
  const salio = p.type === 'domicilio' && p.status === 'ENTREGADO' ? p.courier?.departedAt : null;

  return salio && Math.abs(p.updatedAt - salio) < 60_000 && Date.now() - salio < 45 * 60_000
    ? { ...p, status: 'EN_CAMINO' }
    : p;
};

function pasos(p: Pedido): Estado[] {
  return p.type === 'domicilio'
    ? ['RECIBIDO', 'EN_PREPARACION', 'LISTO', 'EN_CAMINO', 'ENTREGADO']
    : ['RECIBIDO', 'EN_PREPARACION', 'LISTO', 'ENTREGADO'];
}

/** Frase amable según el estado: lo primero que lee el cliente. */
function frase(p: Pedido): { titulo: string; detalle: string } {
  switch (p.status) {
    case 'RECIBIDO':
      return { titulo: 'Recibimos tu pedido', detalle: 'La cocina lo va a empezar en un momento.' };
    case 'EN_PREPARACION':
      return {
        titulo: 'Lo estamos preparando',
        detalle: 'Está en la plancha. Te avisamos aquí cuando esté listo.',
      };
    case 'LISTO':
      return p.type === 'recoger'
        ? { titulo: '¡Listo para recoger!', detalle: 'Ya puedes pasar por él al local.' }
        : p.type === 'mesa'
          ? { titulo: '¡Va para tu mesa!', detalle: 'En un momento te lo servimos.' }
          : { titulo: 'Listo, esperando al domiciliario', detalle: 'Sale en unos minutos.' };
    case 'EN_CAMINO':
      return {
        titulo: 'Tu pedido va en camino',
        detalle: p.courier
          ? `${p.courier.name} lo lleva${p.courier.departedAt ? `, salió a las ${hora(p.courier.departedAt)}` : ''}.`
          : 'Ya salió del local.',
      };
    case 'ENTREGADO':
      return { titulo: 'Entregado', detalle: '¡Buen provecho, parcero!' };
    default:
      return {
        titulo: 'Pedido cancelado',
        detalle: p.cancelReason ?? 'El restaurante canceló este pedido.',
      };
  }
}

function Llamar({ mesa }: { mesa: number }) {
  const llamados = useDatos(() => salon.misLlamados(mesa), 15_000, [mesa]);
  const { ocupado, ejecutar } = useAccion();
  const pendiente = (t: string) => llamados.datos?.some((l) => l.type === t);

  const llamar = (t: 'mesero' | 'cuenta') =>
    ejecutar(async () => {
      await salon.llamar(mesa, t);
      await llamados.recargar();
      avisar(t === 'mesero' ? 'Le avisamos al mesero' : 'Ya te traen la cuenta');
    });

  return (
    <div className="acciones-mesa">
      <button
        className="btn btn-suave btn-grande"
        disabled={ocupado || pendiente('mesero')}
        onClick={() => llamar('mesero')}
      >
        <Icono n={pendiente('mesero') ? 'check' : 'campana'} size={18} />{' '}
        {pendiente('mesero') ? 'Mesero avisado' : 'Llamar al mesero'}
      </button>
      <button
        className="btn btn-coral btn-grande"
        disabled={ocupado || pendiente('cuenta')}
        onClick={() => llamar('cuenta')}
      >
        <Icono n={pendiente('cuenta') ? 'check' : 'cuenta'} size={18} />{' '}
        {pendiente('cuenta') ? 'Cuenta pedida' : 'Pedir la cuenta'}
      </button>
    </div>
  );
}

function OrdenActiva({ p }: { p: Pedido }) {
  const ps = pasos(p);
  const f = frase(p);

  const pasosVista = ps.map((s) => ({
    clave: s,
    texto:
      s === 'ENTREGADO'
        ? p.type === 'mesa'
          ? 'Servido'
          : 'Entregado'
        : ({
            RECIBIDO: 'Recibido',
            EN_PREPARACION: 'Preparando',
            LISTO: 'Listo',
            EN_CAMINO: 'En camino',
          }[s as 'RECIBIDO'] ?? s),
    icono: ICONO[s],
  }));

  return (
    <article className="mi-orden">
      <div className="mi-orden-cabeza">
        <div>
          <span className="muted chico">
            Pedido {numPedido(p.id)} · {p.type === 'mesa' ? `Mesa ${p.tableNumber}` : TIPO[p.type]}{' '}
            · {hace(minutosDesde(p.createdAt))}
          </span>
          <div className="mi-orden-estado">{f.titulo}</div>
          <p className="muted">{f.detalle}</p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <strong className="precio" style={{ fontSize: '1.15rem' }}>
            {dinero(p.total)}
          </strong>
          {p.paid && p.type !== 'mesa' && (
            <div>
              <span className="sello-pago pagado">
                <Icono n="check" size={13} /> Pago recibido
              </span>
            </div>
          )}
        </div>
      </div>
      <Seguimiento pasos={pasosVista} actual={ps.indexOf(p.status)} />
      {p.status === 'EN_CAMINO' && p.courier?.phone && (
        <a className="btn btn-suave" href={`tel:${p.courier.phone}`}>
          <Icono n="celular" size={18} /> Llamar a {p.courier.name}
        </a>
      )}
      {p.type === 'mesa' && p.tableNumber && <Llamar mesa={p.tableNumber} />}
      <details className="desplegable">
        <summary>
          Ver lo que pediste ({p.items.reduce((s, i) => s + i.quantity, 0)}){' '}
          <Icono n="abajo" size={18} />
        </summary>
        <ul className="items" style={{ marginTop: 10 }}>
          {p.items.map((it, k) => (
            <li key={k}>
              <span className="cant">{it.quantity}×</span>
              <span style={{ flex: 1 }}>
                {it.name}
                <Frases c={it.custom} />
              </span>
              <span>{dinero(it.price * it.quantity)}</span>
            </li>
          ))}
        </ul>
        {p.note && (
          <div className="nota" style={{ marginTop: 8 }}>
            <Icono n="nota" size={16} /> {p.note}
          </div>
        )}
        <p className="muted chico" style={{ marginTop: 8 }}>
          Pago en {PAGO[p.paymentMethod]}
        </p>
      </details>
    </article>
  );
}

const COLORES = [
  'var(--t0-tinta)',
  'var(--t1-tinta)',
  'var(--t2-tinta)',
  'var(--t4-tinta)',
  'var(--t5-tinta)',
  'var(--t6-tinta)',
];

function Celebracion({ id }: { id: number }) {
  return (
    <div className="celebrar" role="status">
      {Array.from({ length: 16 }, (_, i) => (
        <span
          key={i}
          className="confeti"
          style={
            {
              left: `${4 + i * 6}%`,
              background: COLORES[i % COLORES.length],
              animationDelay: `${(i % 5) * 90}ms`,
            } as CSSProperties
          }
        />
      ))}
      <div className="celebrar-check">
        <Icono n="check" size={38} />
      </div>
      <h1 style={{ fontSize: '1.8rem' }}>¡Pedido {numPedido(id)} enviado!</h1>
      <p className="muted" style={{ marginTop: 6 }}>
        Lo puedes seguir aquí abajo. La página se actualiza sola.
      </p>
    </div>
  );
}

export default function MisPedidos() {
  const { datos, error, cargando } = useDatos(cuentas.misPedidos, 8000);
  const productos = useDatos(publico.productos);
  const carrito = useCarrito();
  const ir = useNavigate();
  const nuevo = (useLocation().state as { nuevo?: number } | null)?.nuevo;
  const lista = (datos ?? []).map(comoLoVeElCliente);
  const activos = lista.filter((p) => ACTIVOS.includes(p.status));
  const anteriores = lista.filter((p) => !ACTIVOS.includes(p.status));

  const porId = useMemo(
    () => new Map((productos.datos ?? []).map((p) => [p.id, p])),
    [productos.datos],
  );

  const repetir = (p: Pedido) => {
    let n = 0;

    for (const it of p.items) {
      const prod = porId.get(it.productId);

      if (prod?.available !== false && prod) {
        carrito.agregarLinea(prod, it.quantity, it.custom ?? null);
        n++;
      }
    }

    if (!n) {
      avisar('Esos productos ya no están disponibles', 'error');
      return;
    }

    avisar(
      n < p.items.length ? 'Agregamos lo que sigue disponible' : 'Listo, lo pusimos en tu carrito',
    );
    ir('/carrito');
  };

  return (
    <>
      {nuevo && <Celebracion id={nuevo} />}
      {!nuevo && <h1 style={{ marginBottom: 20 }}>Mis pedidos</h1>}
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos && (
        <div className="pila">
          {[0, 1].map((i) => (
            <div key={i} className="esqueleto" style={{ height: 220 }} />
          ))}
        </div>
      )}
      {datos && !datos.length && (
        <Vacio icono="bolsa" pato>
          <h2 style={{ color: 'var(--tinta)' }}>Todavía no has pedido nada</h2>
          <Link to="/productos" className="btn btn-primario">
            Ver el menú
          </Link>
        </Vacio>
      )}
      {activos.length > 0 && (
        <div className="pila" style={{ gap: 18 }}>
          {activos.map((p) => (
            <OrdenActiva key={p.id} p={p} />
          ))}
        </div>
      )}
      {anteriores.length > 0 && (
        <>
          <h2 className="titulo-seccion">Pedidos anteriores</h2>
          <div className="pila">
            {anteriores.map((p) => (
              <div key={p.id} className="anterior">
                <div className="info">
                  <div className="linea" style={{ justifyContent: 'flex-start' }}>
                    <strong>{numPedido(p.id)}</strong>
                    <EstadoBadge estado={p.status} />
                  </div>
                  <p className="muted chico">
                    {p.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                  </p>
                  <span className="muted chico">
                    {fecha(p.createdAt)} · {dinero(p.total)}
                  </span>
                </div>
                <button className="btn btn-suave btn-chico" onClick={() => repetir(p)}>
                  <Icono n="repetir" size={16} /> Pedir de nuevo
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
