import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { admin, pedidos, publico } from '../../../modelo/api/endpoints';
import type { MetodoPago, Pedido, Repartidor, TipoPedido } from '../../../modelo/api/types';
import { avisar, useConfirmar } from '../../componentes/comunes/Avisos';
import Icono, { type NombreIcono } from '../../componentes/comunes/Icono';
import CambiarMesa from '../../componentes/mesas/CambiarMesa';
import MenuMas from '../../componentes/comunes/MenuMas';
import EliminarProducto, { admiteEliminar } from '../../componentes/pedidos/EliminarProducto';
import Frases from '../../componentes/pedidos/Frases';
import Observaciones, { admiteObservaciones } from '../../componentes/pedidos/Observaciones';
import { enlaceMapa } from '../../componentes/pedidos/PedidoCard';
import {
  Aviso,
  Campo,
  CampoDinero,
  EstadoBadge,
  Hoja,
  Opcion,
  Vacio,
} from '../../componentes/comunes/ui';
import {
  dinero,
  dondeEs,
  hace,
  hora,
  METODOS,
  minutosDesde,
  PAGO,
  numPedido,
} from '../../../modelo/reglas/format';
import { useAccion, useDatos } from '../../../controlador/hooks/hooks';
import { juntarItems } from '../../../modelo/reglas/juntarItems';
import { agruparPorMesa, esAgregado } from '../../../modelo/reglas/mesas';
import { useNegocio } from '../../../controlador/estado/negocio';
import { useSesion } from '../../../controlador/estado/sesion';

const ICONO_PAGO: Record<MetodoPago, NombreIcono> = {
  EFECTIVO: 'billete',
  TARJETA: 'tarjeta',
  NEQUI: 'celular',
  DAVIPLATA: 'celular',
  BREB: 'celular',
};

type Filtro = 'todos' | TipoPedido;

const FILTROS: { f: Filtro; texto: string; icono: NombreIcono }[] = [
  { f: 'todos', texto: 'Todos', icono: 'cubiertos' },
  { f: 'recoger', texto: 'Recoger', icono: 'bolsa' },
  { f: 'domicilio', texto: 'Domicilio', icono: 'moto' },
  { f: 'mesa', texto: 'Mesas', icono: 'mesa' },
];

const ICONO_TIPO: Record<TipoPedido, NombreIcono> = {
  recoger: 'bolsa',
  domicilio: 'moto',
  mesa: 'mesa',
};

/** Bandeja: arriba lo que la caja tiene que hacer ya; abajo lo que sigue en cocina y lo ya servido. */
type Seccion = {
  clave: string;
  titulo: string;
  icono: NombreIcono;
  ayuda: string;
  urgente?: boolean;
  plegable?: boolean;
  de: (p: Pedido) => boolean;
};

const SECCIONES: Seccion[] = [
  {
    clave: 'ahora',
    titulo: 'Para hacer ahora',
    icono: 'check',
    ayuda: 'El que más lleva esperando, primero',
    urgente: true,
    de: (p) => p.status === 'EN_CAMINO' || (p.status === 'LISTO' && !p.servedAt),
  },
  {
    clave: 'cocina',
    titulo: 'En cocina',
    icono: 'fuego',
    ayuda: 'Recibidos y en la plancha',
    plegable: true,
    de: (p) => p.status === 'RECIBIDO' || p.status === 'EN_PREPARACION',
  },
  {
    clave: 'servidos',
    titulo: 'Ya servidos en mesa',
    icono: 'mesa',
    ayuda: 'Se cobran desde la cuenta de la mesa',
    plegable: true,
    de: (p) => p.status === 'LISTO' && !!p.servedAt,
  },
];

// Pedidos activos para cajero y administrador (como OrdersScreen.kt + StaffPickup.kt).
export default function Pedidos() {
  const { rol } = useSesion();
  const puedeCaja = rol === 'cajero' || rol === 'admin';
  const { datos, setDatos, error, cargando, recargar } = useDatos(() => pedidos.activos(), 6000);
  const jornada = useDatos(publico.jornada, 30_000);
  const { ocupado, ejecutar } = useAccion();
  const confirmar = useConfirmar();
  // Desde Salón se llega con ?tipo=recoger o ?tipo=domicilio.
  const tipo = useSearchParams()[0].get('tipo');

  const [filtro, setFiltro] = useState<Filtro>(
    () => FILTROS.find((x) => x.f === tipo)?.f ?? 'todos',
  );
  // Cobrar y despachar se hacen en Mesas: la cuenta de la mesa, o el pedido dentro de Para llevar o Domicilios.
  const navegar = useNavigate();

  const abrir = (p: Pedido) =>
    navegar(p.type === 'mesa' ? `/mesa/${p.tableNumber}` : `/fuera/${p.type}/${p.id}`);

  // En el celular "En cocina" empieza plegado para que lo urgente quede a la vista.
  const [plegadas, setPlegadas] = useState<Set<string>>(
    () =>
      new Set(
        window.matchMedia('(max-width: 760px)').matches ? ['cocina', 'servidos'] : ['servidos'],
      ),
  );
  const [abiertos, setAbiertos] = useState<Set<number>>(() => new Set());

  // Pedido (o pedidos de la mesa) al que se le están poniendo observaciones.
  const [observar, setObservar] = useState<Pedido[] | null>(null);

  // Pedido (o pedidos de la mesa) al que se le va a quitar un producto.
  const [eliminar, setEliminar] = useState<Pedido[] | null>(null);
  // Mesa que se va a pasar a otra.
  const [mover, setMover] = useState<number | null>(null);

  /** Todo lo que tiene abierto la mesa de ese pedido. */
  const deMesa = (p: Pedido) =>
    (datos ?? []).filter((x) => x.type === 'mesa' && x.tableNumber === p.tableNumber);

  const reemplazar = (n: Pedido) =>
    setDatos((ds) =>
      (ds ?? [])
        .map((x) => (x.id === n.id ? n : x))
        .filter((x) => !['ENTREGADO', 'CANCELADO'].includes(x.status)),
    );

  const lista = (datos ?? [])
    .filter((p) => filtro === 'todos' || p.type === filtro)
    .sort((a, b) => a.createdAt - b.createdAt);

  const hacer = (_p: Pedido, fn: () => Promise<Pedido>, msg: string) =>
    ejecutar(async () => {
      reemplazar(await fn());
      avisar(msg);
    });

  const cancelar = async (p: Pedido) => {
    const motivo = await confirmar({
      titulo: `¿Cancelar el pedido ${numPedido(p.id)}?`,
      peligro: true,
      icono: 'cerrar',
      boton: 'Sí, cancelar',
      texto: `${p.customerName} · ${dinero(p.total)}. El cliente verá el motivo.`,
      campo: {
        label: 'Motivo (opcional)',
        placeholder: 'Se acabó el producto, el cliente no contesta…',
      },
    });
    if (motivo === false) return;

    hacer(
      p,
      () => pedidos.cancelar(p.id, typeof motivo === 'string' ? motivo : ''),
      `Pedido ${numPedido(p.id)} cancelado`,
    );
  };

  /** El siguiente paso de cada pedido: un solo botón grande. */
  const principal = (p: Pedido) => {
    const b = (texto: string, icono: NombreIcono, fn: () => void, clase = 'btn-primario') => (
      <button className={`btn ${clase}`} style={{ minHeight: 44 }} disabled={ocupado} onClick={fn}>
        <Icono n={icono} size={18} /> {texto}
      </button>
    );

    // Los estados de cocina (empezar, listo) solo los cambia cocina. Cobrar antes de tiempo va en el menú «…».
    if (p.status === 'RECIBIDO' || p.status === 'EN_PREPARACION') {
      return (
        <button className="btn btn-suave" style={{ minHeight: 44 }} disabled>
          <Icono n={p.status === 'RECIBIDO' ? 'reloj' : 'fuego'} size={18} />{' '}
          {p.status === 'RECIBIDO' ? 'Esperando a cocina' : 'En la plancha'}
        </button>
      );
    }

    if (p.status === 'LISTO' && p.type === 'domicilio' && puedeCaja)
      return b('Despachar', 'moto', () => abrir(p));

    if (p.status === 'LISTO' && p.type === 'mesa' && !p.servedAt)
      return b('Ya se sirvió', 'mesa', () =>
        hacer(p, () => pedidos.servido(p.id), `Mesa ${p.tableNumber} servida`),
      );

    if ((p.status === 'LISTO' && p.type === 'recoger') || p.status === 'EN_CAMINO') {
      if (p.paid)
        return b('Entregado', 'check', () =>
          hacer(p, () => pedidos.cambiarEstado(p.id, 'ENTREGADO'), `${numPedido(p.id)} entregado`),
        );

      if (puedeCaja) return b(`Cobrar y entregar · ${dinero(p.total)}`, 'billete', () => abrir(p));

      return (
        <button className="btn btn-suave" style={{ minHeight: 44 }} disabled>
          <Icono n="billete" size={18} /> Falta que caja cobre
        </button>
      );
    }

    if (p.type === 'mesa')
      return p.paid
        ? b(`Liberar mesa ${p.tableNumber}`, 'mesa', () => abrir(p))
        : b(`Cobrar mesa ${p.tableNumber}`, 'billete', () => abrir(p));

    return null;
  };

  /** Acciones secundarias del menú "Más" (las mismas de antes). */
  const opciones = (p: Pedido, cerrar: () => void) => (
    <>
      {admiteObservaciones(p) && (
        <button
          onClick={() => {
            cerrar();
            setObservar([p]);
          }}
        >
          <Icono n="nota" size={17} /> Observaciones
        </button>
      )}
      {p.type === 'mesa' && (
        <button
          onClick={() => {
            cerrar();
            setMover(p.tableNumber!);
          }}
        >
          <Icono n="mesa" size={17} /> Cambiar de mesa
        </button>
      )}
      {p.type === 'mesa' && (
        <Link to={`/mesa/${p.tableNumber}`} onClick={cerrar}>
          <Icono n="cuenta" size={17} /> Ver cuenta de la mesa {p.tableNumber}
        </Link>
      )}
      {puedeCaja &&
        p.type === 'mesa' &&
        !p.paid &&
        ['RECIBIDO', 'EN_PREPARACION'].includes(p.status) && (
          <Link to={`/mesa/${p.tableNumber}`} onClick={cerrar}>
            <Icono n="billete" size={17} /> Cobrar antes de servir
          </Link>
        )}
      {p.phone && (
        <a href={`tel:${p.phone}`} onClick={cerrar}>
          <Icono n="celular" size={17} /> Llamar al cliente
        </a>
      )}
      {puedeCaja && p.type !== 'mesa' && !p.paid && (
        <button
          onClick={() => {
            cerrar();
            abrir(p);
          }}
        >
          <Icono n="billete" size={17} />{' '}
          {['RECIBIDO', 'EN_PREPARACION'].includes(p.status)
            ? 'Cobrar antes de servir'
            : 'Ya pagó: confirmar pago'}
        </button>
      )}
      {puedeCaja && p.type !== 'mesa' && (
        <>
          <hr />
          <span className="muted chico" style={{ padding: '4px 12px', display: 'block' }}>
            Cambiar forma de pago
          </span>
          {METODOS.map((m: MetodoPago) => (
            <button
              key={m}
              disabled={ocupado}
              onClick={() => {
                cerrar();

                if (m !== p.paymentMethod)
                  hacer(p, () => pedidos.cambiarPago(p.id, m), `Pago cambiado a ${PAGO[m]}`);
              }}
            >
              <Icono n={m === p.paymentMethod ? 'check' : 'tarjeta'} size={17} /> {PAGO[m]}
            </button>
          ))}
        </>
      )}
      {(admiteEliminar(p) ||
        (puedeCaja && ['RECIBIDO', 'EN_PREPARACION', 'LISTO'].includes(p.status))) && <hr />}
      {admiteEliminar(p) && (
        <button
          className="peligro"
          onClick={() => {
            cerrar();
            setEliminar(p.type === 'mesa' ? deMesa(p) : [p]);
          }}
        >
          <Icono n="basura" size={17} /> Eliminar producto
        </button>
      )}
      {puedeCaja && ['RECIBIDO', 'EN_PREPARACION', 'LISTO'].includes(p.status) && (
        <button
          className="peligro"
          onClick={() => {
            cerrar();
            cancelar(p);
          }}
        >
          <Icono n="cerrar" size={17} /> Cancelar pedido
        </button>
      )}
    </>
  );

  /** Una mesa con varios pedidos va en una sola fila: el botón actúa sobre todos. */
  const principalGrupo = (ps: Pedido[]) => {
    if (ps.length === 1) return principal(ps[0]);
    const mesa = ps[0].tableNumber;

    if (ps.some((p) => p.status === 'RECIBIDO'))
      return principal(ps.find((p) => p.status === 'RECIBIDO')!);

    if (ps.some((p) => p.status === 'EN_PREPARACION'))
      return principal(ps.find((p) => p.status === 'EN_PREPARACION')!);

    const faltan = ps.filter((p) => p.status === 'LISTO' && !p.servedAt);

    if (faltan.length)
      return (
        <button
          className="btn btn-primario"
          style={{ minHeight: 44 }}
          disabled={ocupado}
          onClick={() =>
            ejecutar(async () => {
              const rs = await Promise.allSettled(faltan.map((p) => pedidos.servido(p.id)));
              for (const x of rs) if (x.status === 'fulfilled') reemplazar(x.value);

              if (rs.some((x) => x.status === 'rejected'))
                throw new Error(`No se pudo marcar todo lo de la mesa ${mesa}. Intenta de nuevo.`);

              avisar(`Mesa ${mesa} servida`);
            })
          }
        >
          <Icono n="mesa" size={18} /> Ya se sirvió
        </button>
      );

    // Si algo de la mesa falta por pagar, se cobra; si todo se pagó antes de servir, solo se libera.
    return principal(ps.find((p) => !p.paid) ?? ps[0]);
  };

  const opcionesGrupo = (ps: Pedido[], cerrar: () => void) =>
    ps.length === 1 ? (
      opciones(ps[0], cerrar)
    ) : (
      <>
        {ps.some(admiteObservaciones) && (
          <button
            onClick={() => {
              cerrar();
              setObservar(ps);
            }}
          >
            <Icono n="nota" size={17} /> Observaciones
          </button>
        )}
        <button
          onClick={() => {
            cerrar();
            setMover(ps[0].tableNumber!);
          }}
        >
          <Icono n="mesa" size={17} /> Cambiar de mesa
        </button>
        <Link to={`/mesa/${ps[0].tableNumber}`} onClick={cerrar}>
          <Icono n="cuenta" size={17} /> Ver cuenta de la mesa {ps[0].tableNumber}
        </Link>
        {puedeCaja &&
          ps.some((p) => !p.paid && ['RECIBIDO', 'EN_PREPARACION'].includes(p.status)) && (
            <Link to={`/mesa/${ps[0].tableNumber}`} onClick={cerrar}>
              <Icono n="billete" size={17} /> Cobrar antes de servir
            </Link>
          )}
        {(ps.some(admiteEliminar) ||
          (puedeCaja &&
            ps.some((p) => ['RECIBIDO', 'EN_PREPARACION', 'LISTO'].includes(p.status)))) && <hr />}
        {ps.some(admiteEliminar) && (
          <button
            className="peligro"
            onClick={() => {
              cerrar();
              setEliminar(deMesa(ps[0]));
            }}
          >
            <Icono n="basura" size={17} /> Eliminar producto
          </button>
        )}
        {puedeCaja &&
          ps
            .filter((p) => ['RECIBIDO', 'EN_PREPARACION', 'LISTO'].includes(p.status))
            .map((p) => (
              <button
                key={p.id}
                className="peligro"
                onClick={() => {
                  cerrar();
                  cancelar(p);
                }}
              >
                <Icono n="cerrar" size={17} /> Cancelar pedido {numPedido(p.id)}
              </button>
            ))}
      </>
    );

  const total = lista.reduce((s, p) => s + p.total, 0);

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Pedidos</h1>
          <p className="sub">
            {lista.length} activos · {dinero(total)} · se actualiza solo
          </p>
        </div>
      </div>
      <div className="filtros-pedidos" role="tablist">
        {FILTROS.map(({ f, texto, icono }) => (
          <button
            key={f}
            role="tab"
            aria-selected={filtro === f}
            className={`filtro ${filtro === f ? 'sel' : ''}`}
            onClick={() => setFiltro(f)}
          >
            <span className="ico">
              <Icono n={icono} size={16} />
            </span>
            {texto}
            <span className="n">
              {(datos ?? []).filter((p) => f === 'todos' || p.type === f).length}
            </span>
          </button>
        ))}
      </div>

      {jornada.datos && !jornada.datos.open && (
        <Aviso tipo="info">
          <Icono n="info" size={18} /> La jornada está cerrada: los clientes no pueden pedir.{' '}
          {puedeCaja && (
            <Link to="/caja" className="btn btn-primario btn-chico">
              Abrir jornada
            </Link>
          )}
        </Aviso>
      )}
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos && (
        <div className="grid">
          {[0, 1, 2].map((i) => (
            <div key={i} className="esqueleto" style={{ height: 240 }} />
          ))}
        </div>
      )}
      {datos && lista.length === 0 && (
        <Vacio icono="bolsa" pato>
          <strong>No hay pedidos activos</strong>Cuando entre uno, suena un aviso.
        </Vacio>
      )}

      {SECCIONES.map((s) => {
        const ps = lista.filter(s.de);
        const grupos = agruparPorMesa(ps);
        if (!ps.length) return null;
        const abierta = !s.plegable || !plegadas.has(s.clave);

        return (
          <section key={s.clave} className={`bandeja ${s.urgente ? 'urgente' : ''}`}>
            <button
              type="button"
              className="bandeja-cabeza"
              disabled={!s.plegable}
              aria-expanded={abierta}
              onClick={() =>
                setPlegadas((x) => {
                  const n = new Set(x);

                  if (n.has(s.clave)) n.delete(s.clave);
                  else n.add(s.clave);

                  return n;
                })
              }
            >
              <Icono n={s.icono} size={19} />
              <strong>{s.titulo}</strong>
              <span className="bandeja-n">{grupos.length}</span>
              <span className="bandeja-ayuda">{s.ayuda}</span>
              {s.plegable && (
                <span className="bandeja-flecha">
                  <Icono n="abajo" size={16} />
                </span>
              )}
            </button>
            {abierta && (
              <div className="bandeja-tabla" role="table">
                <div className="bandeja-titulos" role="row">
                  <span>Pedido</span>
                  <span>Cliente</span>
                  <span>Tiempo</span>
                  <span>Estado</span>
                  <span>Pago</span>
                  <span className="der">Total</span>
                  <span className="der">Acción</span>
                </div>
                {grupos.map((g) => (
                  <Fila
                    key={g.map((p) => p.id).join('-')}
                    ps={g}
                    agregados={
                      new Set(g.filter((p) => esAgregado(p, datos ?? [])).map((p) => p.id))
                    }
                    abierta={abiertos.has(g[0].id)}
                    alternar={() =>
                      setAbiertos((x) => {
                        const n = new Set(x);

                        if (n.has(g[0].id)) n.delete(g[0].id);
                        else n.add(g[0].id);

                        return n;
                      })
                    }
                  >
                    {principalGrupo(g)}
                    <MenuMas
                      titulo={
                        g[0].type === 'mesa'
                          ? `Mesa ${g[0].tableNumber}`
                          : `Pedido ${numPedido(g[0].id)}`
                      }
                    >
                      {(cerrar) => opcionesGrupo(g, cerrar)}
                    </MenuMas>
                  </Fila>
                ))}
              </div>
            )}
          </section>
        );
      })}
      {eliminar && (
        <EliminarProducto
          ps={eliminar}
          cerrar={() => setEliminar(null)}
          listo={(ns) => ns.forEach(reemplazar)}
        />
      )}
      {mover != null && (
        <CambiarMesa
          mesa={mover}
          cerrar={() => setMover(null)}
          listo={() => {
            recargar();
          }}
        />
      )}
      {observar && (
        <Observaciones
          ps={observar}
          cerrar={() => setObservar(null)}
          listo={(ns) => ns.forEach(reemplazar)}
        />
      )}
    </>
  );
}

/** Una fila de la bandeja (una mesa con varios pedidos va junta). Al tocarla se despliegan los productos y los datos. */
function Fila({
  ps,
  agregados,
  abierta,
  alternar,
  children,
}: {
  ps: Pedido[];
  agregados: Set<number>;
  abierta: boolean;
  alternar: () => void;
  children: ReactNode;
}) {
  const p = ps[0];
  const varios = ps.length > 1;
  const min = minutosDesde(p.createdAt);

  const tarde =
    min >= 20 && ps.some((x) => ['RECIBIDO', 'EN_PREPARACION', 'LISTO'].includes(x.status));
  const productos = ps.reduce((s, x) => s + x.items.reduce((t, it) => t + it.quantity, 0), 0);
  const estados = [...new Set(ps.map((x) => x.status))];
  const tomaron = [...new Set(ps.flatMap((x) => (x.takenBy ? [x.takenBy.name] : [])))];

  // Los productos iguales de la mesa, en una sola línea.
  const items = juntarItems(ps).map(({ clave, it, partes }) => ({
    it,
    key: clave,
    nuevos: partes.filter((x) => agregados.has(x.p.id)).reduce((s, x) => s + x.it.quantity, 0),
  }));

  return (
    <div className={`bandeja-fila ${abierta ? 'abierta' : ''}`} role="row">
      <button type="button" className="bf-pedido" aria-expanded={abierta} onClick={alternar}>
        <span className={`bf-ico tipo-${p.type}`}>
          <Icono n={ICONO_TIPO[p.type]} size={19} />
        </span>
        <span className="bf-quien">
          <strong>{dondeEs(p)}</strong>
          <small>
            {ps.map((x, n) => (
              <span key={x.id} className={agregados.has(x.id) ? 'bf-agregado' : ''}>
                {n > 0 && ' + '}
                {numPedido(x.id)}
              </span>
            ))}
            {!varios && ` · ${productos} ${productos === 1 ? 'producto' : 'productos'}`}
          </small>
        </span>
        <span className="bf-flecha">
          <Icono n="abajo" size={15} />
        </span>
      </button>
      <div className="bf-cliente">
        {p.type === 'mesa' ? (
          <>
            <strong>{p.waiter ? `Mesero: ${p.waiter}` : `Mesa ${p.tableNumber}`}</strong>
            {varios ? (
              <small className="bf-agregado">
                {ps.length} pedidos juntos · {productos} productos
              </small>
            ) : (
              agregados.has(p.id) && <small className="bf-agregado">Agregado a la mesa</small>
            )}
          </>
        ) : (
          <>
            <strong>{p.customerName}</strong>
            {p.type === 'domicilio' && p.address ? (
              <small>
                {p.address}
                {p.neighborhood ? `, ${p.neighborhood}` : ''}
              </small>
            ) : (
              p.phone && <small>{p.phone}</small>
            )}
          </>
        )}
      </div>
      <div className={`bf-tiempo ${tarde ? 'tarde' : ''}`}>
        <Icono n="reloj" size={14} /> {hace(min)}
      </div>
      <div className="bf-estado">
        {estados.map((e) => (
          <EstadoBadge key={e} estado={e} />
        ))}
      </div>
      <div className="bf-pago">
        {p.type === 'mesa' ? (
          ps.every((x) => x.paid) ? (
            <>
              <span className="sello-pago pagado">Pagado</span>
              <small className="muted">Cobrado antes de servir</small>
            </>
          ) : ps.some((x) => x.paid) ? (
            <>
              <span className="sello-pago por-cobrar">Falta por cobrar</span>
              <small className="muted">Una parte ya pagó</small>
            </>
          ) : (
            <span className="muted chico">Cuenta de mesa</span>
          )
        ) : (
          <>
            <span className={`sello-pago ${p.paid ? 'pagado' : 'por-cobrar'}`}>
              {p.paid
                ? 'Pagado'
                : p.status === 'EN_CAMINO'
                  ? 'Cobrar al domiciliario'
                  : 'Por cobrar'}
            </span>
            <small className="muted">{PAGO[p.paymentMethod]}</small>
          </>
        )}
      </div>
      <div className="bf-total precio">{dinero(ps.reduce((s, x) => s + x.total, 0))}</div>
      <div className="bf-accion">{children}</div>
      {abierta && (
        <div className="bf-detalle">
          <ul className="caja-items-lista">
            {items.map(({ it, key, nuevos }) => (
              <li key={key} className={nuevos === it.quantity ? 'bf-agregado' : ''}>
                <b>{it.quantity}×</b>
                <span>
                  {it.name}
                  {nuevos > 0 && nuevos < it.quantity && (
                    <small className="bf-agregado">
                      {' '}
                      ({nuevos} {nuevos === 1 ? 'agregado' : 'agregados'})
                    </small>
                  )}
                  <Frases c={it.custom} />
                </span>
              </li>
            ))}
          </ul>
          <div className="bf-datos">
            <span>
              <Icono n="reloj" size={15} /> Entró a las {hora(p.createdAt)}
              {varios && ` · el último a las ${hora(ps[ps.length - 1].createdAt)}`}
            </span>
            {p.phone && (
              <span>
                <Icono n="celular" size={15} /> <a href={`tel:${p.phone}`}>{p.phone}</a>
              </span>
            )}
            {p.location && (
              <span>
                <Icono n="pin" size={15} />{' '}
                <a href={enlaceMapa(p.location)} target="_blank" rel="noreferrer">
                  Ver en el mapa
                </a>
              </span>
            )}
            {p.courier && (
              <span>
                <Icono n="moto" size={15} /> {p.courier.name}
                {p.courier.phone && (
                  <>
                    {' '}
                    · <a href={`tel:${p.courier.phone}`}>{p.courier.phone}</a>
                  </>
                )}
              </span>
            )}
            {tomaron.length > 0 && (
              <span>
                <Icono n="nota" size={15} /> Tomó: <b>{tomaron.join(', ')}</b>
              </span>
            )}
            {!!p.deliveryFee && (
              <span>
                <Icono n="moto" size={15} /> Domicilio: <b>{dinero(p.deliveryFee)}</b>
              </span>
            )}
            {ps
              .filter((x) => x.note)
              .map((x) => (
                <span key={x.id} className="bf-nota">
                  <Icono n="nota" size={15} /> {varios && `${numPedido(x.id)}: `}
                  {x.note}
                </span>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Caja confirma que recibió el dinero (o vio la transferencia). Sin esto, recoger y domicilio no se entregan. */
export function Cobrar({
  pedido,
  entregar,
  cerrar,
  listo,
  pagina,
}: {
  pedido: Pedido;
  entregar: boolean;
  cerrar: () => void;
  listo: (p: Pedido) => void;
  pagina?: boolean;
}) {
  const { negocio } = useNegocio();
  const medios = negocio?.paymentMethods?.length ? negocio.paymentMethods : METODOS;

  const [pago, setPago] = useState<MetodoPago>(
    medios.includes(pedido.paymentMethod) ? pedido.paymentMethod : medios[0],
  );
  const [recibido, setRecibido] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();
  const conCuanto = Number(recibido || 0);
  const vueltas = conCuanto - pedido.total;

  return (
    <Ventana
      pagina={pagina}
      titulo={
        entregar
          ? `Cobrar y entregar ${numPedido(pedido.id)}`
          : `Confirmar pago de ${numPedido(pedido.id)}`
      }
      icono="billete"
      tono="ok"
      cerrar={cerrar}
      sub={
        <>
          {pedido.customerName} · {pedido.type === 'domicilio' ? 'Domicilio' : 'Para recoger'}
        </>
      }
      pie={
        <button
          className="btn btn-primario btn-grande"
          style={{ flex: 1 }}
          disabled={ocupado || (pago === 'EFECTIVO' && conCuanto > 0 && vueltas < 0)}
          onClick={() =>
            ejecutar(async () => {
              let n = await pedidos.confirmarPago(pedido.id, pago);
              if (entregar) n = await pedidos.cambiarEstado(pedido.id, 'ENTREGADO');
              listo(n);
            }, setError)
          }
        >
          <Icono n="check" size={18} /> {entregar ? 'Pagó: entregar' : 'Confirmar pago'} ·{' '}
          {dinero(pedido.total)}
        </button>
      }
    >
      <div className="form">
        <div className="gran-total">
          <span className="muted">A cobrar</span>
          <strong>{dinero(pedido.total)}</strong>
        </div>
        <div>
          <span className="campo-label">¿Cómo pagó?</span>
          <div className="opciones" style={{ marginTop: 8 }}>
            {medios.map((m) => (
              <Opcion
                key={m}
                icono={ICONO_PAGO[m]}
                titulo={PAGO[m]}
                desc={m === pedido.paymentMethod ? 'El que eligió el cliente' : undefined}
                sel={pago === m}
                onClick={() => setPago(m)}
              />
            ))}
          </div>
        </div>
        {pago === 'EFECTIVO' && (
          <label className="campo">
            <span className="campo-label">
              ¿Con cuánto paga? (opcional, para calcular las vueltas)
            </span>
            <CampoDinero
              valor={recibido}
              cambiar={setRecibido}
              placeholder={pedido.total.toLocaleString('es-CO')}
            />
            {conCuanto > 0 && (
              <span className={`vueltas ${vueltas < 0 ? 'falta' : ''}`}>
                {vueltas < 0 ? (
                  <>
                    Faltan <b>{dinero(-vueltas)}</b>
                  </>
                ) : (
                  <>
                    Vueltas: <b>{dinero(vueltas)}</b>
                  </>
                )}
              </span>
            )}
          </label>
        )}
        {pago !== 'EFECTIVO' && (
          <Aviso tipo="info">
            <Icono n="info" size={18} /> Confirma solo cuando veas la transferencia o el pago
            aprobado.
          </Aviso>
        )}
        {error && <Aviso>{error}</Aviso>}
      </div>
    </Ventana>
  );
}

export function Despachar({
  pedido,
  cerrar,
  listo,
  pagina,
}: {
  pedido: Pedido;
  cerrar: () => void;
  listo: (p: Pedido) => void;
  pagina?: boolean;
}) {
  const [q, setQ] = useState('');
  const [celular, setCelular] = useState('');
  const { negocio } = useNegocio();

  const [envio, setEnvioCampo] = useState(() => {
    const v = pedido.deliveryFee || negocio?.delivery?.fee || 0;
    return v ? String(v) : '';
  });
  // El valor sugerido de Configuración llega cuando cargan los datos del negocio, si caja aún no escribió nada.
  const tocado = useRef(false);

  const setEnvio = (v: string) => {
    tocado.current = true;
    setEnvioCampo(v);
  };

  const sugerido = negocio?.delivery?.fee ?? 0;

  useEffect(() => {
    if (!tocado.current && !pedido.deliveryFee && sugerido) setEnvioCampo(String(sugerido));
  }, [sugerido, pedido.deliveryFee]);

  // El pago no se pregunta al despachar: si ya estaba pagado, el pedido queda finalizado;
  // si no, sale «En camino» y se cobra al volver con «Cobrar y entregar».
  const finaliza = pedido.paid;
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();
  const sugerencias = useDatos<Repartidor[]>(() => admin.buscarRepartidor(q), 0, [q]);
  const listoParaSalir = !!q.trim() && !ocupado;

  const salir = () => {
    if (!listoParaSalir) return;
    setError(null);

    ejecutar(
      async () =>
        listo(
          await pedidos.despachar(pedido.id, {
            courier: q.trim(),
            phone: celular.trim(),
            collect: 'domiciliario',
            deliveryFee: Number(envio || 0),
          }),
        ),
      setError,
    );
  };

  return (
    <Ventana
      pagina={pagina}
      titulo={`Despachar pedido ${numPedido(pedido.id)}`}
      icono="moto"
      tono="coral"
      cerrar={cerrar}
      sub={
        <>
          <Icono n="pin" size={14} /> {pedido.address}
          {pedido.neighborhood ? `, ${pedido.neighborhood}` : ''}
          {pedido.location && (
            <>
              {' '}
              ·{' '}
              <a href={enlaceMapa(pedido.location)} target="_blank" rel="noreferrer">
                Ver en el mapa
              </a>
            </>
          )}
        </>
      }
      pie={
        <button
          type="submit"
          form="despachar"
          className="btn btn-primario btn-grande"
          disabled={!listoParaSalir}
        >
          <Icono n="moto" size={18} /> {finaliza ? 'Despachar y finalizar' : 'Despachar'}
        </button>
      }
    >
      <form
        id="despachar"
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          salir();
        }}
      >
        <div className="fila">
          <Campo label="Nombre o código del domiciliario">
            <input
              autoFocus
              required
              value={q}
              onChange={(e) => setQ(e.target.value)}
              maxLength={60}
              autoComplete="off"
            />
          </Campo>
          <Campo label="Celular (opcional)">
            <input
              value={celular}
              onChange={(e) => setCelular(e.target.value)}
              maxLength={20}
              inputMode="tel"
              placeholder="300 123 4567"
              autoComplete="off"
            />
          </Campo>
        </div>
        {!!sugerencias.datos?.length && (
          <div className="pila" style={{ gap: 8 }}>
            <span className="campo-label">O toca uno registrado</span>
            {sugerencias.datos.map((r, i) => (
              <button
                key={r.id}
                type="button"
                className="repartidor"
                style={{ animationDelay: `${i * 40}ms` }}
                onClick={() => {
                  setQ(r.code);
                  setCelular(r.phone);
                }}
              >
                <span className="avatar">{r.name.slice(0, 1).toUpperCase()}</span>
                <span style={{ flex: 1 }}>
                  <strong>{r.name}</strong>
                  <br />
                  <span className="muted chico">
                    {r.code} · {r.phone}
                  </span>
                </span>
                {r.code === q ? <Icono n="check" size={18} /> : <Icono n="chevron" size={18} />}
              </button>
            ))}
          </div>
        )}
        {/* El domicilio es opcional y solo sirve para saber cuánto paga el cliente: no suma a las ventas del local. */}
        <div className="cobro-domi">
          <Campo label="Valor del domicilio (opcional)">
            <CampoDinero valor={envio} cambiar={setEnvio} />
          </Campo>
          <div className="linea">
            <span className="muted">Total de los productos</span>
            <strong>{dinero(pedido.total)}</strong>
          </div>
          {Number(envio || 0) > 0 && (
            <div className="linea">
              <span className="muted">Domicilio</span>
              <strong>{dinero(Number(envio))}</strong>
            </div>
          )}
          <div className="linea cobro-total">
            <span>Total que paga el cliente</span>
            <strong>{dinero(pedido.total + Number(envio || 0))}</strong>
          </div>
          <p className="muted chico">El domicilio no suma a las ventas del local.</p>
        </div>
        <p className="muted chico">
          {finaliza
            ? 'Ya está pagado: al despachar queda finalizado y pasa al Historial.'
            : 'Sale «En camino». Cuando el domiciliario entregue el dinero, toca «Cobrar y entregar».'}
        </p>
        {error && <Aviso>{error}</Aviso>}
      </form>
    </Ventana>
  );
}

/** La misma ventana de cobro o despacho, como hoja emergente o dentro de la pantalla del pedido. */
function Ventana({
  pagina,
  titulo,
  sub,
  icono,
  tono,
  cerrar,
  pie,
  children,
}: {
  pagina?: boolean;
  titulo: string;
  sub?: ReactNode;
  icono: NombreIcono;
  tono: 'ok' | 'coral';
  cerrar: () => void;
  pie: ReactNode;
  children: ReactNode;
}) {
  if (!pagina)
    return (
      <Hoja titulo={titulo} sub={sub} icono={icono} tono={tono} cerrar={cerrar} pie={pie}>
        {children}
      </Hoja>
    );

  return (
    <section className="cobro-panel" aria-label={titulo}>
      <div className="cobro-panel-cabeza">
        <span className={`hoja-ico tono-ico-${tono}`}>
          <Icono n={icono} size={22} />
        </span>
        <div>
          <h2>{titulo}</h2>
          {sub && <p className="muted">{sub}</p>}
        </div>
      </div>
      <div className="cobro-panel-cuerpo">{children}</div>
      <div className="cobro-panel-pie">{pie}</div>
    </section>
  );
}
