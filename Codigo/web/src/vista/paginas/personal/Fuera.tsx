import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { pedidos } from '../../../modelo/api/endpoints';
import type { Pedido } from '../../../modelo/api/types';
import EliminarProducto, { admiteEliminar } from '../../componentes/pedidos/EliminarProducto';
import Icono from '../../componentes/comunes/Icono';
import Observaciones, { admiteObservaciones } from '../../componentes/pedidos/Observaciones';
import { Aviso, EstadoBadge } from '../../componentes/comunes/ui';
import { dinero, hace, minutosDesde, numPedido } from '../../../modelo/reglas/format';
import { useDatos } from '../../../controlador/hooks/hooks';
import { useSesion } from '../../../controlador/estado/sesion';

// Pantalla propia de "Para llevar" o "Domicilios": los pedidos activos y el botón para tomar uno nuevo.
export default function Fuera() {
  const { tipo } = useParams();
  const { rol } = useSesion();
  const activos = useDatos(() => pedidos.activos(), 6000);
  const [observar, setObservar] = useState<Pedido | null>(null);
  const [eliminar, setEliminar] = useState<Pedido | null>(null);
  if (tipo !== 'recoger' && tipo !== 'domicilio') return <Navigate to="/salon" replace />;

  const dom = tipo === 'domicilio';

  const lista = activos.datos
    ?.filter((p) => p.type === tipo)
    .sort((a, b) => a.createdAt - b.createdAt);
  // Caja y administrador cobran y despachan desde Pedidos; el mesero solo los ve.
  const verPedidos = rol !== 'mesero';

  return (
    <>
      <Link to="/salon" className="btn btn-texto volver">
        <Icono n="atras" size={18} /> Mesas
      </Link>
      <div className="fuera-pantalla-cabeza">
        <span className={`fuera-ico fuera-ico-${tipo}`}>
          <Icono n={dom ? 'moto' : 'bolsa'} size={24} />
        </span>
        <div>
          <h1>{dom ? 'Domicilios' : 'Para llevar'}</h1>
          <p className="muted">
            {!lista
              ? 'Cargando…'
              : lista.length === 0
                ? 'No hay pedidos activos.'
                : `${lista.length} ${lista.length === 1 ? 'pedido activo' : 'pedidos activos'}`}
          </p>
        </div>
      </div>

      <div className="fuera-pantalla-acciones">
        <Link className="btn btn-primario btn-grande" to={`/fuera/${tipo}/nuevo`}>
          <Icono n="mas" size={18} /> {dom ? 'Nuevo domicilio' : 'Nuevo pedido para llevar'}
        </Link>
        {verPedidos && !!lista?.length && (
          <Link className="btn btn-borde btn-grande" to={`/pedidos?tipo=${tipo}`}>
            <Icono n="billete" size={18} /> Cobrar o entregar
          </Link>
        )}
      </div>

      {activos.error && !activos.datos && (
        <Aviso>No pudimos cargar los pedidos. {activos.error}</Aviso>
      )}
      {!lista ? (
        <div className="esqueleto" style={{ height: 160 }} />
      ) : lista.length === 0 ? (
        <p className="muted fuera-vacio" style={{ padding: '32px 0' }}>
          {dom
            ? 'Cuando entre un domicilio, aparece aquí.'
            : 'Cuando entre un pedido para llevar, aparece aquí.'}
        </p>
      ) : (
        <ul className="fuera-lista fuera-lista-pantalla">
          {lista.map((p) => (
            <li key={p.id}>
              <div className="linea">
                <strong>{p.customerName}</strong>
                <EstadoBadge estado={p.status} />
              </div>
              <span className="muted chico">
                Pedido {numPedido(p.id)} · {hace(minutosDesde(p.createdAt))}
              </span>
              {dom && p.address && (
                <span className="chico fuera-dir">
                  <Icono n="pin" size={14} /> {p.address}
                  {p.neighborhood ? `, ${p.neighborhood}` : ''}
                </span>
              )}
              <span className="chico">
                {p.items
                  .map(
                    (i) => `${i.quantity}× ${i.name}${i.custom?.note ? ` (${i.custom.note})` : ''}`,
                  )
                  .join(', ')}
              </span>
              {p.note && (
                <span className="chico">
                  <b>Nota:</b> {p.note}
                </span>
              )}
              <div className="linea chico">
                <span className={`sello-pago ${p.paid ? 'pagado' : 'por-cobrar'}`}>
                  {p.paid ? 'Pagado' : 'Por cobrar'}
                </span>
                <strong>{dinero(p.total)}</strong>
              </div>
              {/* Se puede corregir mientras no esté listo ni pagado. */}
              <div className="fuera-botones">
                {/* Caja cobra o despacha aquí mismo, en la pantalla del pedido. */}
                {verPedidos &&
                  (p.status === 'LISTO' && dom ? (
                    <Link className="btn btn-primario btn-chico" to={`/fuera/${tipo}/${p.id}`}>
                      <Icono n="moto" size={16} /> Despachar
                    </Link>
                  ) : (
                    !p.paid &&
                    (p.status === 'LISTO' || p.status === 'EN_CAMINO') && (
                      <Link className="btn btn-primario btn-chico" to={`/fuera/${tipo}/${p.id}`}>
                        <Icono n="billete" size={16} /> Cobrar y entregar
                      </Link>
                    )
                  ))}
                {['RECIBIDO', 'EN_PREPARACION'].includes(p.status) && !p.paid && (
                  <Link className="btn btn-borde btn-chico" to={`/fuera/${tipo}/${p.id}/editar`}>
                    <Icono n="editar" size={16} /> Editar pedido
                  </Link>
                )}
                {/* Las observaciones se pueden poner aunque ya esté pagado: no cambian el precio. */}
                {admiteObservaciones(p) && (
                  <button className="btn btn-borde btn-chico" onClick={() => setObservar(p)}>
                    <Icono n="nota" size={16} /> Observaciones
                  </button>
                )}
                {admiteEliminar(p) && (
                  <button
                    className="btn btn-borde btn-chico elim-abrir"
                    onClick={() => setEliminar(p)}
                  >
                    <Icono n="basura" size={16} /> Eliminar producto
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {eliminar && (
        <EliminarProducto
          ps={[eliminar]}
          cerrar={() => setEliminar(null)}
          listo={() => {
            activos.recargar();
          }}
        />
      )}
      {observar && (
        <Observaciones
          ps={[observar]}
          cerrar={() => setObservar(null)}
          listo={() => {
            activos.recargar();
          }}
        />
      )}
    </>
  );
}
