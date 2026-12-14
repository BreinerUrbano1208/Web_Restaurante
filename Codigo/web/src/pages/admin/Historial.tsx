import { useState } from 'react';
import { admin, pedidos } from '../../api/endpoints';
import type { Jornada } from '../../api/types';
import { Aviso, Campo, Cargando, Encabezado, EstadoBadge, Hoja, Vacio } from '../../components/ui';
import Frases from '../../components/Frases';
import { dinero, dondeEs, fecha, PAGO } from '../../lib/format';
import { useDatos } from '../../lib/hooks';
import { ResumenJornada } from '../personal/Caja';

// Historial de pedidos y cierres de caja (solo administrador).
export default function Historial() {
  const [vista, setVista] = useState<'pedidos' | 'jornadas'>('pedidos');
  return (
    <>
      <Encabezado titulo="Historial">
        <div className="segmentos">
          <button className={vista === 'pedidos' ? 'sel' : ''} onClick={() => setVista('pedidos')}>Pedidos</button>
          <button className={vista === 'jornadas' ? 'sel' : ''} onClick={() => setVista('jornadas')}>Cierres de caja</button>
        </div>
      </Encabezado>
      {vista === 'pedidos' ? <HistorialPedidos /> : <HistorialJornadas />}
    </>
  );
}

function HistorialPedidos() {
  const [filtro, setFiltro] = useState({ q: '', status: '', from: '', to: '' });
  const [aplicado, setAplicado] = useState(filtro);
  const q = Object.fromEntries(Object.entries(aplicado).filter(([, v]) => v));
  const { datos, error, cargando } = useDatos(() => pedidos.historial({ ...q, limit: '200' }), 0, [JSON.stringify(aplicado)]);
  const total = (datos ?? []).filter((p) => p.status === 'ENTREGADO').reduce((s, p) => s + p.total, 0);

  return (
    <>
      <form className="tarjeta fila" style={{ marginBottom: 16, alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); setAplicado(filtro); }}>
        <Campo label="Cliente o celular"><input value={filtro.q} onChange={(e) => setFiltro({ ...filtro, q: e.target.value })} /></Campo>
        <Campo label="Estado">
          <select value={filtro.status} onChange={(e) => setFiltro({ ...filtro, status: e.target.value })}>
            <option value="">Todos</option><option value="ENTREGADO">Entregados</option><option value="CANCELADO">Cancelados</option>
          </select>
        </Campo>
        <Campo label="Desde"><input type="date" value={filtro.from} onChange={(e) => setFiltro({ ...filtro, from: e.target.value })} /></Campo>
        <Campo label="Hasta"><input type="date" value={filtro.to} onChange={(e) => setFiltro({ ...filtro, to: e.target.value })} /></Campo>
        <button className="btn btn-primario">Buscar</button>
      </form>
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos ? <Cargando /> : !datos?.length ? <Vacio>No hay pedidos con esos filtros.</Vacio> : (
        <>
          <p className="muted">{datos.length} pedidos · vendido {dinero(total)}</p>
          <div className="tabla-envoltura">
            <table>
              <thead><tr><th>#</th><th>Fecha</th><th>Cliente</th><th>Tipo</th><th>Productos</th><th>Pago</th><th>Atendió</th><th>Estado</th><th className="num">Total</th></tr></thead>
              <tbody>
                {datos.map((p) => (
                  <tr key={p.id}>
                    <td>{p.id}</td><td>{fecha(p.createdAt)}</td>
                    <td>{p.customerName}<div className="muted chico">{p.phone}</div></td>
                    <td>{dondeEs(p)}</td>
                    <td className="chico">{p.items.map((i, k) => <div key={k}>{i.quantity}× {i.name}<Frases c={i.custom} /></div>)}</td>
                    <td>{PAGO[p.paymentMethod]}</td>
                    <td className="chico">
                      {p.takenBy && <div>Tomó: {p.takenBy.name}</div>}
                      {p.waiter && p.waiter !== p.takenBy?.name && <div>Mesero: {p.waiter}</div>}
                      {p.paidBy && <div>Cobró: {p.paidBy.name}</div>}
                      {!p.takenBy && !p.waiter && !p.paidBy && <span className="muted">—</span>}
                    </td>
                    <td><EstadoBadge estado={p.status} /></td>
                    <td className="num">{dinero(p.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

function HistorialJornadas() {
  const { datos, error, cargando } = useDatos(admin.jornadas);
  const [ver, setVer] = useState<Jornada | null>(null);
  return (
    <>
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos ? <Cargando /> : !datos?.length ? <Vacio>Aún no hay jornadas cerradas.</Vacio> : (
        <div className="tabla-envoltura">
          <table>
            <thead><tr><th>Abrió</th><th>Cerró</th><th>Por</th><th className="num">Pedidos</th><th className="num">Ventas</th><th></th></tr></thead>
            <tbody>
              {datos.map((j) => (
                <tr key={j.id}>
                  <td>{fecha(j.openedAt)}</td><td>{j.closedAt ? fecha(j.closedAt) : '—'}</td><td>{j.closedByName ?? j.closedBy ?? '—'}</td>
                  <td className="num">{j.orders ?? 0}</td><td className="num">{dinero(j.total ?? 0)}</td>
                  <td><button className="btn btn-suave btn-chico" onClick={() => setVer(j)}>Ver</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {ver && (
        <Hoja titulo={`Jornada del ${fecha(ver.openedAt)}`} icono="historial" cerrar={() => setVer(null)}>
          <ResumenJornada j={ver} />
          <PedidosJornada id={ver.id} />
        </Hoja>
      )}
    </>
  );
}

function PedidosJornada({ id }: { id: number }) {
  const { datos } = useDatos(() => admin.pedidosDeJornada(id), 0, [id]);
  if (!datos) return <Cargando />;
  return (
    <div className="pila" style={{ marginTop: 16 }}>
      <h3>Pedidos ({datos.length})</h3>
      {datos.map((p) => (
        <div key={p.id} className="linea chico">
          <span>#{p.id} · {p.customerName} · {dondeEs(p)}</span>
          <span><EstadoBadge estado={p.status} /> {dinero(p.total)}</span>
        </div>
      ))}
    </div>
  );
}
