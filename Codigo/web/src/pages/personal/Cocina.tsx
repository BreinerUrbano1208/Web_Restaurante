import { pedidos } from '../../api/endpoints';
import type { Estado, Pedido } from '../../api/types';
import { avisar } from '../../components/Avisos';
import Icono, { type NombreIcono } from '../../components/Icono';
import PedidoCard from '../../components/PedidoCard';
import { Aviso } from '../../components/ui';
import { useAccion, useAvisoNuevos, useDatos } from '../../lib/hooks';

const COLUMNAS: { estado: Estado; titulo: string; clase: string; icono: NombreIcono; vacio: string; siguiente?: Estado; boton?: string; botonIcono?: NombreIcono }[] = [
  { estado: 'RECIBIDO', titulo: 'Nuevos', clase: 'col-nuevos', icono: 'campana', vacio: 'Sin pedidos nuevos', siguiente: 'EN_PREPARACION', boton: 'Empezar', botonIcono: 'fuego' },
  { estado: 'EN_PREPARACION', titulo: 'En la plancha', clase: 'col-preparando', icono: 'fuego', vacio: 'Nada en preparación', siguiente: 'LISTO', boton: 'Está listo', botonIcono: 'check' },
  { estado: 'LISTO', titulo: 'Listos para entregar', clase: 'col-listos', icono: 'check', vacio: 'Nada esperando' },
];

// Pantalla de cocina: se actualiza sola cada 5 s y suena cuando entra un pedido nuevo.
export default function Cocina() {
  const { datos, setDatos, error, cargando } = useDatos(() => pedidos.activos(), 5000);
  const { ocupado, ejecutar } = useAccion();
  const enCocina = (datos ?? []).filter((p) => ['RECIBIDO', 'EN_PREPARACION', 'LISTO'].includes(p.status))
    .sort((a, b) => a.createdAt - b.createdAt);
  useAvisoNuevos(datos ? enCocina.filter((p) => p.status === 'RECIBIDO').map((p) => p.id) : undefined);

  const avanzar = (p: Pedido, a: Estado) => ejecutar(async () => {
    const nuevo = await pedidos.cambiarEstado(p.id, a);
    setDatos((ds) => (ds ?? []).map((x) => (x.id === p.id ? nuevo : x)));
    avisar(a === 'LISTO' ? `#${p.id} listo para entregar` : `#${p.id} a la plancha`);
  });

  const cuantos = (e: Estado) => enCocina.filter((p) => p.status === e).length;

  return (
    <div className="cocina">
      <div className="encabezado">
        <div>
          <h1>Cocina</h1>
          <p className="sub">Se actualiza sola y suena cuando entra un pedido. Los más antiguos van primero.</p>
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
          return (
            <section key={c.estado} className={`columna ${c.clase}`}>
              <div className="columna-cabeza">
                <span className="ico"><Icono n={c.icono} size={19} /></span>
                <h2>{c.titulo}</h2>
                <span className="n">{lista.length}</span>
              </div>
              {cargando && !datos && <div className="esqueleto" style={{ height: 180 }} />}
              {datos && lista.length === 0 && <div className="columna-vacia"><Icono n={c.icono} size={28} />{c.vacio}</div>}
              {lista.map((p) => (
                <PedidoCard key={p.id} p={p} mostrarCliente={false} mostrarPrecio={false}>
                  {c.siguiente && (
                    <button className={`btn ${c.estado === 'RECIBIDO' ? 'btn-primario' : 'btn-suave'} btn-siguiente`} disabled={ocupado} onClick={() => avanzar(p, c.siguiente!)}>
                      <Icono n={c.botonIcono!} size={19} /> {c.boton}
                    </button>
                  )}
                </PedidoCard>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
