import { Link, useNavigate, useParams } from 'react-router-dom';
import { pedidos } from '../../../modelo/api/endpoints';
import type { Pedido } from '../../../modelo/api/types';
import { avisar } from '../../componentes/comunes/Avisos';
import Icono from '../../componentes/comunes/Icono';
import PedidoCard from '../../componentes/pedidos/PedidoCard';
import { Aviso, EstadoBadge, Vacio } from '../../componentes/comunes/ui';
import { dondeEs, numPedido } from '../../../modelo/reglas/format';
import { useDatos } from '../../../controlador/hooks/hooks';
import { Cobrar, Despachar } from './Pedidos';

// Pantalla propia de un pedido para llevar o domicilio: a la izquierda el pedido completo,
// a la derecha lo que toca hacer (cobrar, cobrar y entregar, o despachar). Vive dentro de Mesas → Para llevar / Domicilios.
export default function CobroPedido() {
  const params = useParams();
  const id = Number(params.id);
  const seccion = params.tipo === 'domicilio' ? 'domicilio' : 'recoger';
  const aSeccion = `/fuera/${seccion}`;
  const navegar = useNavigate();
  const { datos, error } = useDatos(() => pedidos.activos(), 6000);
  const p = datos?.find((x) => x.id === id);
  const volver = () => navegar(aSeccion);

  const cabeza = (
    <Link to={aSeccion} className="btn btn-texto volver">
      <Icono n="atras" size={18} /> {seccion === 'domicilio' ? 'Domicilios' : 'Para llevar'}
    </Link>
  );

  if (error && !datos)
    return (
      <>
        {cabeza}
        <Aviso>No pudimos cargar el pedido. {error}</Aviso>
      </>
    );

  if (!datos)
    return (
      <>
        {cabeza}
        <div className="esqueleto" style={{ height: 320 }} />
      </>
    );

  if (!p)
    return (
      <>
        {cabeza}
        <Vacio icono="check">
          <strong>Este pedido ya no está activo</strong>Puede que ya se haya entregado o cancelado.
        </Vacio>
      </>
    );

  // Las mesas se cobran desde su cuenta, con todo lo que pidieron.
  if (p.type === 'mesa')
    return (
      <>
        {cabeza}
        <Vacio icono="mesa">
          <strong>Es un pedido de la mesa {p.tableNumber}</strong>
          <Link className="btn btn-primario" to={`/mesa/${p.tableNumber}`}>
            Ir a la cuenta de la mesa
          </Link>
        </Vacio>
      </>
    );

  const despachar = p.type === 'domicilio' && p.status === 'LISTO';
  const entregar = p.status === 'EN_CAMINO' || (p.status === 'LISTO' && p.type === 'recoger');

  const listo = (n: Pedido) => {
    avisar(
      despachar
        ? `${numPedido(n.id)} salió con ${n.courier?.name ?? 'el repartidor'}${n.status === 'ENTREGADO' ? '. Pedido finalizado' : ''}`
        : n.status === 'ENTREGADO'
          ? `${numPedido(n.id)} cobrado y entregado`
          : `Pago de ${numPedido(n.id)} confirmado`,
    );
    volver();
  };

  return (
    <>
      {cabeza}
      <div className="cobro-pedido-cabeza">
        <h1>{dondeEs(p)}</h1>
        <span className="muted">Pedido {numPedido(p.id)}</span>
        <EstadoBadge estado={p.status} />
      </div>
      <div className="cobro-pedido">
        <div className="cobro-pedido-detalle">
          <PedidoCard p={p} />
        </div>
        {despachar ? (
          <Despachar pagina pedido={p} cerrar={volver} listo={listo} />
        ) : !p.paid ? (
          <Cobrar pagina pedido={p} entregar={entregar} cerrar={volver} listo={listo} />
        ) : (
          <Aviso tipo="info">
            <Icono n="check" size={18} /> Este pedido ya está pagado.{' '}
            {entregar ? 'Ya se puede entregar.' : 'Espera a que cocina lo termine.'}
          </Aviso>
        )}
      </div>
    </>
  );
}
