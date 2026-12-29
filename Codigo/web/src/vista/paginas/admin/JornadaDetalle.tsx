import { Link, useParams } from 'react-router-dom';
import { admin } from '../../../modelo/api/endpoints';
import Frases from '../../componentes/pedidos/Frases';
import Icono from '../../componentes/comunes/Icono';
import TablaPedidos from '../../componentes/pedidos/TablaPedidos';
import { Aviso, Cargando, Miniatura, Vacio } from '../../componentes/comunes/ui';
import { productosVendidos } from '../../../modelo/reglas/caja';
import { diaLargo, dinero, fecha, hora } from '../../../modelo/reglas/format';
import { useDatos } from '../../../controlador/hooks/hooks';
import { quienAbrio, ResumenJornada } from '../personal/Caja';

// Una jornada por dentro: sus cuentas, los productos vendidos y todos sus pedidos.
export default function JornadaDetalle() {
  const id = Number(useParams().id);
  const jornadas = useDatos(admin.jornadas, 15_000);
  const pedidos = useDatos(() => admin.pedidosDeJornada(id), 15_000, [id]);
  const j = jornadas.datos?.find((x) => x.id === id);

  const volver = (
    <Link to="/admin/historial" className="btn btn-texto volver">
      <Icono n="atras" size={18} /> Historial
    </Link>
  );

  if (!j) {
    return (
      <>
        {volver}
        {jornadas.error ? (
          <Aviso>{jornadas.error}</Aviso>
        ) : jornadas.cargando || !jornadas.datos ? (
          <Cargando />
        ) : (
          <Vacio icono="historial">No encontramos esa jornada.</Vacio>
        )}
      </>
    );
  }

  const vendidos = productosVendidos(pedidos.datos ?? []);
  const unidades = vendidos.reduce((s, v) => s + v.cantidad, 0);

  return (
    <>
      {volver}
      <div className="saludo">
        <div>
          <span className={`punto ${j.open ? 'abierto' : 'cerrado'}`}>
            {j.open ? 'Jornada abierta' : 'Jornada cerrada'}
          </span>
          <h1 className="jornada-titulo">{diaLargo(j.openedAt)}</h1>
          <p className="muted">
            Abrió <strong>{quienAbrio(j)}</strong> a las {hora(j.openedAt)}
            {j.closedAt && (
              <>
                {' '}
                · Cerró <strong>{j.closedByName ?? j.closedBy ?? '—'}</strong>, {fecha(j.closedAt)}
              </>
            )}
          </p>
          <p className="jornada-nota" style={{ marginTop: 6 }}>
            <Icono n="nota" size={15} />{' '}
            {j.note || <span className="muted">Sin observaciones</span>}
          </p>
        </div>
      </div>
      <ResumenJornada j={j} />

      {pedidos.error && <Aviso>{pedidos.error}</Aviso>}
      {!pedidos.datos ? (
        pedidos.cargando && <Cargando />
      ) : (
        <>
          <h2 className="titulo-seccion">
            Productos vendidos <span className="cuenta">{unidades}</span>
          </h2>
          {!vendidos.length ? (
            <Vacio icono="bolsa">
              Todavía no hay productos vendidos. Cuentan cuando el pedido se entrega.
            </Vacio>
          ) : (
            <ul className="vendidos">
              {vendidos.map((v) => (
                <li key={v.nombre}>
                  <Miniatura src={null} cat={v.categoria} nombre={v.nombre} desc={null} />
                  <div className="info">
                    <strong>{v.nombre}</strong>
                    <span className="muted chico">{v.categoria}</span>
                    {v.formas.some((f) => f.clave) &&
                      v.formas.map((f) => (
                        <div key={f.clave} className="vendido-forma">
                          <b>{f.cantidad}×</b>
                          {f.clave ? (
                            <Frases c={f.custom} />
                          ) : (
                            <span className="muted">Sin cambios</span>
                          )}
                        </div>
                      ))}
                  </div>
                  <div className="vendido-num">
                    <strong>{v.cantidad}×</strong>
                    <span>{dinero(v.total)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <h2 className="titulo-seccion">
            Pedidos <span className="cuenta">{pedidos.datos.length}</span>
          </h2>
          {pedidos.datos.length ? (
            <TablaPedidos lista={pedidos.datos} />
          ) : (
            <Vacio icono="bolsa">Esta jornada no tiene pedidos.</Vacio>
          )}
        </>
      )}
    </>
  );
}
