import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { pedidos } from '../../api/endpoints';
import type { Pedido } from '../../api/types';
import Icono from '../../components/Icono';
import TomarPedido from '../../components/TomarPedido';
import { Aviso, EstadoBadge } from '../../components/ui';
import { dinero, hace, minutosDesde, numPedido } from '../../lib/format';
import { useDatos } from '../../lib/hooks';
import { useSesion } from '../../state/sesion';

// Pantalla propia de "Para llevar" o "Domicilios": los pedidos activos y el botón para tomar uno nuevo.
export default function Fuera() {
  const { tipo } = useParams();
  const { rol } = useSesion();
  const activos = useDatos(() => pedidos.activos(), 6000);
  const [tomar, setTomar] = useState(false);
  const [editar, setEditar] = useState<Pedido | null>(null);
  if (tipo !== 'recoger' && tipo !== 'domicilio') return <Navigate to="/salon" replace />;

  const dom = tipo === 'domicilio';
  const lista = activos.datos?.filter((p) => p.type === tipo).sort((a, b) => a.createdAt - b.createdAt);
  // Caja y administrador cobran y despachan desde Pedidos; el mesero solo los ve.
  const verPedidos = rol !== 'mesero';

  return (
    <>
      <Link to="/salon" className="btn btn-texto volver"><Icono n="atras" size={18} /> Mesas</Link>
      <div className="fuera-pantalla-cabeza">
        <span className={`fuera-ico fuera-ico-${tipo}`}><Icono n={dom ? 'moto' : 'bolsa'} size={24} /></span>
        <div>
          <h1>{dom ? 'Domicilios' : 'Para llevar'}</h1>
          <p className="muted">{!lista ? 'Cargando…' : lista.length === 0 ? 'No hay pedidos activos.' : `${lista.length} ${lista.length === 1 ? 'pedido activo' : 'pedidos activos'}`}</p>
        </div>
      </div>

      <div className="fuera-pantalla-acciones">
        <button className="btn btn-primario btn-grande" onClick={() => setTomar(true)}><Icono n="mas" size={18} /> {dom ? 'Nuevo domicilio' : 'Nuevo pedido para llevar'}</button>
        {verPedidos && !!lista?.length && <Link className="btn btn-borde btn-grande" to={`/pedidos?tipo=${tipo}`}><Icono n="billete" size={18} /> Cobrar o entregar</Link>}
      </div>

      {activos.error && !activos.datos && <Aviso>No pudimos cargar los pedidos. {activos.error}</Aviso>}
      {!lista ? <div className="esqueleto" style={{ height: 160 }} /> : lista.length === 0 ? (
        <p className="muted fuera-vacio" style={{ padding: '32px 0' }}>{dom ? 'Cuando entre un domicilio, aparece aquí.' : 'Cuando entre un pedido para llevar, aparece aquí.'}</p>
      ) : (
        <ul className="fuera-lista fuera-lista-pantalla">
          {lista.map((p) => (
            <li key={p.id}>
              <div className="linea"><strong>{p.customerName}</strong><EstadoBadge estado={p.status} /></div>
              <span className="muted chico">Pedido {numPedido(p.id)} · {hace(minutosDesde(p.createdAt))}</span>
              {dom && p.address && <span className="chico fuera-dir"><Icono n="pin" size={14} /> {p.address}{p.neighborhood ? `, ${p.neighborhood}` : ''}</span>}
              <span className="chico">{p.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}</span>
              <div className="linea chico"><span className={`sello-pago ${p.paid ? 'pagado' : 'por-cobrar'}`}>{p.paid ? 'Pagado' : 'Por cobrar'}</span><strong>{dinero(p.total)}</strong></div>
              {/* Se puede corregir mientras no esté listo ni pagado. */}
              <div className="fuera-botones">
                {/* Caja cobra o despacha aquí mismo, en la pantalla del pedido. */}
                {verPedidos && (p.status === 'LISTO' && dom
                  ? <Link className="btn btn-primario btn-chico" to={`/fuera/${tipo}/${p.id}`}><Icono n="moto" size={16} /> Despachar</Link>
                  : !p.paid && (p.status === 'LISTO' || p.status === 'EN_CAMINO') && <Link className="btn btn-primario btn-chico" to={`/fuera/${tipo}/${p.id}`}>
                    <Icono n="billete" size={16} /> Cobrar y entregar</Link>)}
                {['RECIBIDO', 'EN_PREPARACION'].includes(p.status) && !p.paid && (
                  <button className="btn btn-borde btn-chico" onClick={() => setEditar(p)}><Icono n="editar" size={16} /> Editar pedido</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {editar && <TomarPedido destino={{ tipo }} editar={editar} cerrar={() => setEditar(null)} listo={() => { setEditar(null); activos.recargar(); }} />}
      {tomar && <TomarPedido destino={{ tipo }} cerrar={() => setTomar(false)} listo={() => { setTomar(false); activos.recargar(); }} />}
    </>
  );
}
