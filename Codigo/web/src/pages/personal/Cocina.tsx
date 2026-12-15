import { pedidos } from '../../api/endpoints';
import type { Estado, Pedido } from '../../api/types';
import { avisar } from '../../components/Avisos';
import Icono, { type NombreIcono } from '../../components/Icono';
import BebidasCard from '../../components/BebidasCard';
import GrupoMesa from '../../components/GrupoMesa';
import PedidoCard from '../../components/PedidoCard';
import { Aviso } from '../../components/ui';
import { numPedido } from '../../lib/format';
import { useAccion, useAvisoNuevos, useDatos } from '../../lib/hooks';
import { esBebida } from '../../lib/categoria';
import { agruparPorMesa, esAgregado, mesaCompleta, otrosDeMesa } from '../../lib/mesas';
import { useSesion } from '../../state/sesion';
import { porSalida } from '../../lib/ordenPedidos';

const COLUMNAS: { estado: Estado; titulo: string; clase: string; icono: NombreIcono; vacio: string; siguiente?: Estado; boton?: string; botonIcono?: NombreIcono }[] = [
  { estado: 'RECIBIDO', titulo: 'Nuevos', clase: 'col-nuevos', icono: 'campana', vacio: 'Sin pedidos nuevos', siguiente: 'EN_PREPARACION', boton: 'Empezar', botonIcono: 'fuego' },
  { estado: 'EN_PREPARACION', titulo: 'En la plancha', clase: 'col-preparando', icono: 'fuego', vacio: 'Nada en preparación', siguiente: 'LISTO', boton: 'Está listo', botonIcono: 'check' },
  { estado: 'LISTO', titulo: 'Listos para entregar', clase: 'col-listos', icono: 'check', vacio: 'Nada esperando' },
];

// Pantalla de cocina: se actualiza sola cada 5 s y suena cuando entra un pedido nuevo.
export default function Cocina() {
  const { datos, setDatos, error, cargando } = useDatos(() => pedidos.activos(), 5000);
  const { ocupado, ejecutar } = useAccion();
  const { rol } = useSesion();
  const enCocina = (datos ?? []).filter((p) => ['RECIBIDO', 'EN_PREPARACION', 'LISTO'].includes(p.status))
    .sort((a, b) => a.createdAt - b.createdAt);
  // Cocina oye el audio de components/Sonidos.tsx; aquí solo queda el pitido del administrador.
  useAvisoNuevos(datos && rol === 'admin' ? enCocina.filter((p) => p.status === 'RECIBIDO').map((p) => p.id) : undefined);

  const avanzar = (p: Pedido, a: Estado) => ejecutar(async () => {
    const nuevo = await pedidos.cambiarEstado(p.id, a);
    setDatos((ds) => (ds ?? []).map((x) => (x.id === p.id ? nuevo : x)));
    avisar(a === 'LISTO' ? `${numPedido(p.id)} listo para entregar` : `${numPedido(p.id)} a la plancha`);
  });

  // Una mesa se empieza completa: todos sus pedidos nuevos pasan juntos a la plancha.
  const empezarMesa = (ps: Pedido[]) => ejecutar(async () => {
    const rs = await Promise.allSettled(ps.map((p) => pedidos.cambiarEstado(p.id, 'EN_PREPARACION')));
    const listos = new Map(rs.flatMap((r) => (r.status === 'fulfilled' ? [[r.value.id, r.value] as const] : [])));
    setDatos((ds) => (ds ?? []).map((x) => listos.get(x.id) ?? x));
    const fallo = rs.findIndex((r) => r.status === 'rejected');
    if (fallo >= 0) throw new Error(`El pedido ${numPedido(ps[fallo].id)} de la mesa ${ps[fallo].tableNumber} no se pudo empezar. Intenta de nuevo.`);
    avisar(`Mesa ${ps[0].tableNumber} completa a la plancha`);
  });

  const cuantos = (e: Estado) => enCocina.filter((p) => p.status === e).length;

  return (
    <div className="cocina">
      <div className="encabezado">
        <div>
          <h1>Cocina</h1>
          <p className="sub">Se actualiza sola y suena cuando entra un pedido. Por preparar: primero los más antiguos. Listos: primero los que acaban de salir.</p>
        </div>
        <div className="cocina-resumen">
          <span className="estado-RECIBIDO">{cuantos('RECIBIDO')} nuevos</span>
          <span className="estado-EN_PREPARACION">{cuantos('EN_PREPARACION')} preparando</span>
          <span className="estado-LISTO">{cuantos('LISTO')} listos</span>
        </div>
      </div>
      {error && <Aviso>{error}</Aviso>}
      <div className="tablero">
        {COLUMNAS.map((c) => {
          const lista = enCocina.filter((p) => p.status === c.estado);
          if (c.estado === 'LISTO') lista.sort(porSalida);
          return (
            <section key={c.estado} className={`columna ${c.clase}`}>
              <div className="columna-cabeza">
                <span className="ico"><Icono n={c.icono} size={19} /></span>
                <h2>{c.titulo}</h2>
                <span className="n">{lista.length}</span>
              </div>
              {cargando && !datos && <div className="esqueleto" style={{ height: 180 }} />}
              {datos && lista.length === 0 && <div className="columna-vacia"><Icono n={c.icono} size={28} />{c.vacio}</div>}
              {agruparPorMesa(lista).map((g) => (
                <GrupoMesa key={g[0].id} mesa={g[0].tableNumber} cuantos={g.length} completa={mesaCompleta(g[0], enCocina)}
                  pie={c.estado === 'RECIBIDO' && (
                    <button className="btn btn-primario btn-siguiente" disabled={ocupado} onClick={() => empezarMesa(g)}>
                      <Icono n="fuego" size={19} /> Empezar toda la mesa
                    </button>
                  )}>
                  {g.map((p) => {
                    const agregado = esAgregado(p, enCocina);
                    // En los nuevos de una mesa con varios pedidos hay un solo botón para todos (abajo del grupo).
                    const boton = c.siguiente && !(c.estado === 'RECIBIDO' && g.length > 1) && (
                      <button className={`btn ${c.estado === 'RECIBIDO' ? 'btn-primario' : 'btn-suave'} btn-siguiente`} disabled={ocupado} onClick={() => avanzar(p, c.siguiente!)}>
                        <Icono n={c.botonIcono!} size={19} /> {c.boton}
                      </button>
                    );
                    // Solo bebidas: tarjeta pequeña, para que los platos resalten más.
                    if (p.items.length > 0 && p.items.every((it) => esBebida(it.category))) {
                      return <BebidasCard key={p.id} p={p} agregado={agregado}>{boton}</BebidasCard>;
                    }
                    return (
                      <PedidoCard key={p.id} p={p} mostrarCliente={false} mostrarPrecio={false} bebidasChicas agregado={agregado} otros={otrosDeMesa(p, enCocina)}>
                        {boton}
                      </PedidoCard>
                    );
                  })}
                </GrupoMesa>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
