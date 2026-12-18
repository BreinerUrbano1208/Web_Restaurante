import { Link } from 'react-router-dom';
import { admin } from '../../api/endpoints';
import Icono, { type NombreIcono } from '../../components/Icono';
import { Aviso, Vacio } from '../../components/ui';
import { hace } from '../../lib/format';
import { useDatos } from '../../lib/hooks';

const ACCESOS: { a: string; titulo: string; desc: string; icono: NombreIcono; tono: number }[] = [
  { a: '/pedidos', titulo: 'Pedidos', desc: 'Lo que está entrando', icono: 'bolsa', tono: 4 },
  { a: '/cocina', titulo: 'Cocina', desc: 'Tablero de preparación', icono: 'fuego', tono: 0 },
  { a: '/salon', titulo: 'Mesas', desc: 'Pedidos en mesa y llamados', icono: 'mesa', tono: 1 },
  { a: '/caja', titulo: 'Caja', desc: 'Abrir y cerrar jornada', icono: 'billete', tono: 2 },
  { a: '/admin/productos', titulo: 'Productos', desc: 'Menú, precios y fotos', icono: 'hamburguesa', tono: 3 },
  { a: '/admin/mesas', titulo: 'Configurar mesas', desc: 'Zonas y capacidad', icono: 'mesa', tono: 7 },
  { a: '/admin/personal', titulo: 'Personal', desc: 'Cuentas del equipo', icono: 'personas', tono: 5 },
  { a: '/admin/historial', titulo: 'Historial', desc: 'Pedidos y cierres', icono: 'historial', tono: 4 },
  { a: '/admin/negocio', titulo: 'Negocio', desc: 'Horario, pagos, impuestos', icono: 'ajustes', tono: 0 },
];

// Inicio del administrador: los accesos a cada apartado con iconos grandes y, debajo, los avisos.
export default function Panel() {
  const alertas = useDatos(admin.alertas, 15_000);
  return (
    <>
      <h1 className="sr-only">Inicio</h1>
      {/* Todas las funciones, siempre a la vista al entrar: iconos grandes, fáciles de tocar. */}
      <nav className="accesos accesos-grandes" aria-label="Todas las funciones">
        {ACCESOS.map((x, i) => (
          <Link key={x.a} to={x.a} className={`acceso-tile tono-${x.tono}`} style={{ animationDelay: `${i * 30}ms` }}>
            <span className="ico"><Icono n={x.icono} size={34} /></span>
            <strong>{x.titulo}</strong>
            <small>{x.desc}</small>
          </Link>
        ))}
      </nav>

      <h2 className="titulo-seccion">Avisos <span className="cuenta">{alertas.datos?.length ?? 0}</span></h2>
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
    </>
  );
}
