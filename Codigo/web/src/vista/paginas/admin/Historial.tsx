import { useState } from 'react';
import { Link } from 'react-router-dom';
import { admin, pedidos } from '../../../modelo/api/endpoints';
import type { Jornada } from '../../../modelo/api/types';
import Icono from '../../componentes/comunes/Icono';
import TablaPedidos from '../../componentes/pedidos/TablaPedidos';
import { Aviso, Campo, Cargando, Encabezado, Vacio } from '../../componentes/comunes/ui';
import { cuentasDe } from '../../../modelo/reglas/caja';
import { diaLargo, dinero, fecha, hora, PAGO } from '../../../modelo/reglas/format';
import { useDatos } from '../../../controlador/hooks/hooks';
import { quienAbrio } from '../personal/Caja';

// Historial del administrador: primero las jornadas (la abierta arriba) y, al entrar en una, todo lo que se vendió.
export default function Historial() {
  const [vista, setVista] = useState<'jornadas' | 'pedidos'>('jornadas');

  return (
    <>
      <Encabezado titulo="Historial">
        <div className="segmentos">
          <button
            className={vista === 'jornadas' ? 'sel' : ''}
            onClick={() => setVista('jornadas')}
          >
            Jornadas
          </button>
          <button className={vista === 'pedidos' ? 'sel' : ''} onClick={() => setVista('pedidos')}>
            Buscar pedidos
          </button>
        </div>
      </Encabezado>
      {vista === 'jornadas' ? <HistorialJornadas /> : <HistorialPedidos />}
    </>
  );
}

function HistorialJornadas() {
  const { datos, error, cargando } = useDatos(admin.jornadas, 15_000);

  return (
    <>
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos ? (
        <Cargando />
      ) : !datos ? null : !datos.length ? (
        <Vacio icono="historial">
          Aún no hay jornadas. Aparecen aquí desde que se abre la caja.
        </Vacio>
      ) : (
        <div className="jornadas">
          {datos.map((j) => (
            <TarjetaJornada key={j.id} j={j} />
          ))}
        </div>
      )}
    </>
  );
}

function TarjetaJornada({ j }: { j: Jornada }) {
  const c = cuentasDe(j);
  const hoy = new Date(j.openedAt).toDateString() === new Date().toDateString();

  const otroDia =
    j.closedAt && new Date(j.closedAt).toDateString() !== new Date(j.openedAt).toDateString();

  return (
    <Link to={`/admin/historial/${j.id}`} className={`jornada ${j.open ? 'abierta' : ''}`}>
      <div className="jornada-cabeza">
        <div>
          <h2>
            {hoy ? 'Hoy, ' : ''}
            {diaLargo(j.openedAt)}
          </h2>
          <p className="muted chico">
            {hora(j.openedAt)} –{' '}
            {j.closedAt ? (otroDia ? fecha(j.closedAt) : hora(j.closedAt)) : 'sigue abierta'}
          </p>
        </div>
        <span className={`punto ${j.open ? 'abierto' : 'cerrado'}`}>
          {j.open ? 'Abierta' : 'Cerrada'}
        </span>
      </div>
      <div className="jornada-quien">
        <span>
          <Icono n="llave" size={15} /> Abrió <b>{quienAbrio(j)}</b>
        </span>
        {!j.open && (
          <span>
            <Icono n="check" size={15} /> Cerró <b>{j.closedByName ?? j.closedBy ?? '—'}</b>
          </span>
        )}
        <span>
          <Icono n="bolsa" size={15} /> <b>{j.orders ?? 0}</b> pedidos entregados
        </span>
      </div>
      <p className="jornada-nota">
        <Icono n="nota" size={15} /> {j.note || <span className="muted">Sin observaciones</span>}
      </p>
      <div className="jornada-cuentas">
        {(j.byMethod ?? []).map((m) => (
          <div key={m.method}>
            <span>{PAGO[m.method]}</span>
            <b>{dinero(m.total)}</b>
          </div>
        ))}
        <div>
          <span>Propinas</span>
          <b>{dinero(c.propinas)}</b>
        </div>
        {c.impuesto > 0 && (
          <div>
            <span>Impuesto</span>
            <b>{dinero(c.impuesto)}</b>
          </div>
        )}
        <div>
          <span>Base de caja</span>
          <b>{dinero(c.base)}</b>
        </div>
      </div>
      <div className="jornada-total">
        <span>{j.open ? 'Total hasta ahora' : 'Total al cerrar'}</span>
        <strong>{dinero(c.total)}</strong>
        {c.domicilios > 0 && (
          <span className="muted chico jornada-dom">
            + {dinero(c.domicilios)} de domicilios (del domiciliario, no suman)
          </span>
        )}
        <span className="jornada-ver">
          Ver lo vendido <Icono n="chevron" size={16} />
        </span>
      </div>
    </Link>
  );
}

function HistorialPedidos() {
  const [filtro, setFiltro] = useState({ q: '', status: '', from: '', to: '' });
  const [aplicado, setAplicado] = useState(filtro);
  const q = Object.fromEntries(Object.entries(aplicado).filter(([, v]) => v));

  const { datos, error, cargando } = useDatos(() => pedidos.historial({ ...q, limit: '200' }), 0, [
    JSON.stringify(aplicado),
  ]);

  const total = (datos ?? [])
    .filter((p) => p.status === 'ENTREGADO')
    .reduce((s, p) => s + p.total, 0);

  return (
    <>
      <form
        className="tarjeta fila"
        style={{ marginBottom: 16, alignItems: 'end' }}
        onSubmit={(e) => {
          e.preventDefault();
          setAplicado(filtro);
        }}
      >
        <Campo label="Cliente o celular">
          <input value={filtro.q} onChange={(e) => setFiltro({ ...filtro, q: e.target.value })} />
        </Campo>
        <Campo label="Estado">
          <select
            value={filtro.status}
            onChange={(e) => setFiltro({ ...filtro, status: e.target.value })}
          >
            <option value="">Todos</option>
            <option value="ENTREGADO">Entregados</option>
            <option value="CANCELADO">Cancelados</option>
          </select>
        </Campo>
        <Campo label="Desde">
          <input
            type="date"
            value={filtro.from}
            onChange={(e) => setFiltro({ ...filtro, from: e.target.value })}
          />
        </Campo>
        <Campo label="Hasta">
          <input
            type="date"
            value={filtro.to}
            onChange={(e) => setFiltro({ ...filtro, to: e.target.value })}
          />
        </Campo>
        <button className="btn btn-primario">Buscar</button>
      </form>
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos ? (
        <Cargando />
      ) : !datos?.length ? (
        <Vacio>No hay pedidos con esos filtros.</Vacio>
      ) : (
        <>
          <p className="muted">
            {datos.length} pedidos · vendido {dinero(total)}
          </p>
          <TablaPedidos lista={datos} />
        </>
      )}
    </>
  );
}
