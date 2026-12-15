import { Link } from 'react-router-dom';
import { admin, jornada } from '../../api/endpoints';
import type { Jornada } from '../../api/types';
import Icono, { type NombreIcono } from '../../components/Icono';
import { Aviso, Vacio } from '../../components/ui';
import { dinero, hace } from '../../lib/format';
import { useDatos } from '../../lib/hooks';
import { useSesion } from '../../state/sesion';

const ACCESOS: { a: string; titulo: string; desc: string; icono: NombreIcono; tono: number }[] = [
  { a: '/pedidos', titulo: 'Pedidos', desc: 'Lo que está entrando', icono: 'bolsa', tono: 4 },
  { a: '/cocina', titulo: 'Cocina', desc: 'Tablero de preparación', icono: 'fuego', tono: 0 },
  { a: '/salon', titulo: 'Salón', desc: 'Mesas y llamados', icono: 'mesa', tono: 1 },
  { a: '/caja', titulo: 'Caja', desc: 'Abrir y cerrar jornada', icono: 'billete', tono: 2 },
  { a: '/admin/productos', titulo: 'Productos', desc: 'Menú, precios y fotos', icono: 'hamburguesa', tono: 3 },
  { a: '/admin/mesas', titulo: 'Mesas', desc: 'Zonas y capacidad', icono: 'mesa', tono: 7 },
  { a: '/admin/personal', titulo: 'Personal', desc: 'Cuentas del equipo', icono: 'personas', tono: 5 },
  { a: '/admin/repartidores', titulo: 'Repartidores', desc: 'Quién lleva domicilios', icono: 'moto', tono: 6 },
  { a: '/admin/historial', titulo: 'Historial', desc: 'Pedidos y cierres', icono: 'historial', tono: 4 },
  { a: '/admin/negocio', titulo: 'Negocio', desc: 'Horario, pagos, impuestos', icono: 'ajustes', tono: 0 },
];

function saludo() {
  const h = new Date().getHours();
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
}

// Inicio del administrador (AdminScreens.kt): ventas de hoy, avisos y accesos a todo.
export default function Panel() {
  const { sesion } = useSesion();
  const alertas = useDatos(admin.alertas, 15_000);
  const resumen = useDatos(jornada.resumen, 20_000);
  const j = resumen.datos?.open ? (resumen.datos as Jornada) : null;

  return (
    <>
      <div className="saludo">
        <div>
          <span className={`punto ${j ? 'abierto' : 'cerrado'}`}>{j ? 'Jornada abierta' : 'Jornada cerrada'}</span>
          <h1 style={{ marginTop: 10 }}>{saludo()}, {sesion?.user?.name ?? 'admin'}</h1>
          <p className="muted">{j ? 'Así va el día.' : 'Abre la jornada para empezar a recibir pedidos.'}</p>
        </div>
        <Link className="btn btn-primario btn-grande" to="/caja"><Icono n={j ? 'billete' : 'llave'} size={18} /> {j ? 'Ver caja' : 'Abrir jornada'}</Link>
      </div>

      {j && (
        <div className="stats">
          <div className="stat"><span>Ventas de la jornada</span><strong>{dinero(j.total)}</strong></div>
          <div className="stat"><span>Pedidos entregados</span><strong>{j.orders}</strong></div>
          <div className="stat"><span>En curso ahora</span><strong>{j.active}</strong></div>
          <div className="stat"><span>Promedio por pedido</span><strong>{dinero(j.averageTicket)}</strong></div>
        </div>
      )}

      <h2 className="titulo-seccion" style={{ marginTop: 8 }}>Avisos <span className="cuenta">{alertas.datos?.length ?? 0}</span></h2>
      {alertas.error && <Aviso>{alertas.error}</Aviso>}
      {alertas.cargando && !alertas.datos ? <div className="esqueleto" style={{ height: 70 }} /> : !alertas.datos?.length ? (
        <Vacio icono="check"><strong>Todo en orden</strong>No hay nada que requiera tu atención.</Vacio>
      ) : (
        <div className="pila">
          {alertas.datos.map((a, i) => (
            <div key={a.id} className={`alerta-fila ${a.kind === 'urgent' ? 'urgente' : ''}`} style={{ animationDelay: `${i * 40}ms` }}>
              <span className="ico"><Icono n={a.kind === 'urgent' ? 'alerta' : 'info'} size={19} /></span>
              <div className="info">
                <strong>{a.title}</strong>
                <div className="muted chico">{a.detail}{a.minutes ? ` · ${hace(a.minutes)}` : ''}</div>
              </div>
              <span className="etiqueta">{a.category}</span>
            </div>
          ))}
        </div>
      )}

      <h2 className="titulo-seccion">Todo el restaurante</h2>
      <div className="accesos">
        {ACCESOS.map((x) => (
          <Link key={x.a} to={x.a} className={`acceso-tile tono-${x.tono}`}>
            <span className="ico"><Icono n={x.icono} size={22} /></span>
            <strong>{x.titulo}</strong>
            <small>{x.desc}</small>
          </Link>
        ))}
      </div>
    </>
  );
}
