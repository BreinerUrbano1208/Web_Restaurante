import { useState } from 'react';
import { Link } from 'react-router-dom';
import { admin, jornada, pedidos } from '../../../modelo/api/endpoints';
import type { Estado, Pedido } from '../../../modelo/api/types';
import Icono, { type NombreIcono } from '../../componentes/comunes/Icono';
import { Aviso, Vacio } from '../../componentes/comunes/ui';
import { dinero, hace, minutosDesde, numPedido } from '../../../modelo/reglas/format';
import { resumir } from '../../../modelo/reglas/juntarItems';
import { useDatos } from '../../../controlador/hooks/hooks';

// En el celular no hay menú izquierdo: los apartados van como iconos grandes arriba del inicio.
const ACCESOS: { a: string; titulo: string; desc: string; icono: NombreIcono; tono: number }[] = [
  { a: '/pedidos', titulo: 'Pedidos', desc: 'Lo que está entrando', icono: 'bolsa', tono: 4 },
  { a: '/cocina', titulo: 'Cocina', desc: 'Tablero de preparación', icono: 'fuego', tono: 0 },
  { a: '/salon', titulo: 'Mesas', desc: 'Pedidos en mesa y llamados', icono: 'mesa', tono: 1 },
  { a: '/caja', titulo: 'Caja', desc: 'Abrir y cerrar jornada', icono: 'billete', tono: 2 },
  { a: '/reservas', titulo: 'Reservas', desc: 'Mesas apartadas', icono: 'calendario', tono: 6 },
  {
    a: '/admin/negocio',
    titulo: 'Configuración',
    desc: 'Local, productos, mesas, personal e historial',
    icono: 'ajustes',
    tono: 0,
  },
];

const COLUMNAS: { titulo: string; estados: Estado[]; clase: string }[] = [
  { titulo: 'Recibido', estados: ['RECIBIDO'], clase: 'estado-RECIBIDO' },
  { titulo: 'En preparación', estados: ['EN_PREPARACION'], clase: 'estado-EN_PREPARACION' },
  { titulo: 'Listo o en camino', estados: ['LISTO', 'EN_CAMINO'], clase: 'estado-LISTO' },
];

const dondeDe = (p: Pedido) =>
  p.type === 'mesa'
    ? `Mesa ${p.tableNumber}`
    : p.type === 'domicilio'
      ? 'Domicilio'
      : 'Para llevar';

const enlaceDe = (p: Pedido) =>
  p.type === 'mesa' && p.tableNumber ? `/mesa/${p.tableNumber}` : `/pedidos?tipo=${p.type}`;

// Inicio del administrador: cómo va el día, los pedidos en vivo y los avisos. Los apartados están en el menú izquierdo.
export default function Panel() {
  const alertas = useDatos(admin.alertas, 15_000);
  const resumen = useDatos(jornada.resumen, 15_000);
  const activos = useDatos(() => pedidos.activos(), 8000);
  const mesas = useDatos(admin.mesas, 15_000);
  const [todosAvisos, setTodosAvisos] = useState(false);

  const j = resumen.datos && resumen.datos.open ? resumen.datos : null;
  const lista = (activos.datos ?? []).slice().sort((a, b) => a.createdAt - b.createdAt);
  const cuenta = (t: Pedido['type']) => lista.filter((p) => p.type === t).length;
  const ocupadas = mesas.datos?.filter((m) => m.occupied).length ?? 0;
  const urgentes = alertas.datos?.filter((a) => a.kind === 'urgent').length ?? 0;
  const avisos = alertas.datos ?? [];
  const avisosVista = todosAvisos ? avisos : avisos.slice(0, 5);

  return (
    <>
      <div className="encabezado panel-cabeza">
        <div>
          <h1>Inicio</h1>
          <p className="muted">
            {j
              ? `Jornada abierta desde las ${new Date(j.openedAt).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}`
              : resumen.datos
                ? 'La caja está cerrada'
                : 'Así va el día de hoy'}
          </p>
        </div>
        <div className="panel-cabeza-acc">
          <Link to="/pedidos" className="btn btn-borde">
            <Icono n="bolsa" size={18} /> Ver pedidos
          </Link>
          <Link to="/caja" className="btn btn-primario">
            <Icono n="billete" size={18} /> Ir a caja
          </Link>
        </div>
      </div>

      <nav className="accesos accesos-grandes solo-sin-menu" aria-label="Todas las funciones">
        {ACCESOS.map((x, i) => (
          <Link
            key={x.a}
            to={x.a}
            className={`acceso-tile tono-${x.tono}`}
            style={{ animationDelay: `${i * 30}ms` }}
          >
            <span className="ico">
              <Icono n={x.icono} size={34} />
            </span>
            <strong>{x.titulo}</strong>
            <small>{x.desc}</small>
          </Link>
        ))}
      </nav>

      <div className="panel-cifras">
        <Link to="/caja" className="panel-cifra destacada">
          <span>Ventas de hoy</span>
          <strong>{j ? dinero(j.total) : '—'}</strong>
          <small>
            {j
              ? `${j.orders} ${j.orders === 1 ? 'pedido cobrado' : 'pedidos cobrados'}`
              : 'Abre la caja para empezar'}
          </small>
          <span className="ico">
            <Icono n="billete" size={20} />
          </span>
        </Link>
        <Link to="/pedidos" className="panel-cifra">
          <span>Pedidos activos</span>
          <strong>{activos.datos ? lista.length : '—'}</strong>
          <small>
            {cuenta('mesa')} mesa · {cuenta('recoger')} llevar · {cuenta('domicilio')} domicilio
          </small>
          <span className="ico tono-4">
            <Icono n="bolsa" size={20} />
          </span>
        </Link>
        <Link to="/salon" className="panel-cifra">
          <span>Mesas ocupadas</span>
          <strong>{mesas.datos ? `${ocupadas} / ${mesas.datos.length}` : '—'}</strong>
          <small>{mesas.datos ? `${mesas.datos.length - ocupadas} libres` : ' '}</small>
          <span className="ico tono-1">
            <Icono n="mesa" size={20} />
          </span>
        </Link>
        <div className={`panel-cifra ${urgentes ? 'urgente' : ''}`}>
          <span>Avisos urgentes</span>
          <strong>{alertas.datos ? urgentes : '—'}</strong>
          <small>{urgentes ? 'Pedidos demorados o mesas esperando' : 'Todo en orden'}</small>
          <span className="ico tono-0">
            <Icono n="alerta" size={20} />
          </span>
        </div>
      </div>

      <div className="panel-cuerpo">
        <section aria-label="Pedidos en vivo">
          <div className="panel-sec">
            <h2>Pedidos en vivo</h2>
            <Link to="/pedidos" className="btn btn-texto btn-chico">
              Abrir pedidos
            </Link>
          </div>
          {activos.error && !activos.datos && <Aviso>{activos.error}</Aviso>}
          {!activos.datos ? (
            <div className="esqueleto" style={{ height: 220 }} />
          ) : (
            <div className="panel-columnas">
              {COLUMNAS.map((c) => {
                const de = lista.filter((p) => c.estados.includes(p.status));

                return (
                  <div key={c.titulo} className="panel-columna">
                    <div className="panel-columna-cabeza">
                      <span className={`badge ${c.clase}`}>{c.titulo}</span>
                      <span className="cuenta">{de.length}</span>
                    </div>
                    {de.length === 0 ? (
                      <p className="muted chico panel-vacio">Ninguno</p>
                    ) : (
                      de.map((p) => (
                        <Link key={p.id} to={enlaceDe(p)} className="panel-pedido">
                          <strong>
                            {numPedido(p.id)} · {dondeDe(p)}
                          </strong>
                          <span className="muted chico">
                            {p.customerName} · {hace(minutosDesde(p.createdAt))}
                          </span>
                          <span className="linea chico">
                            <span className="panel-items">
                              {resumir(p.items)
                                .map((i) => `${i.quantity}× ${i.name}`)
                                .join(', ')}
                            </span>
                            <b>{dinero(p.total)}</b>
                          </span>
                        </Link>
                      ))
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section aria-label="Avisos" className="panel-avisos">
          <div className="panel-sec">
            <h2>
              Avisos <span className="cuenta">{avisos.length}</span>
            </h2>
            {avisos.length > 5 && (
              <button
                className="btn btn-texto btn-chico"
                onClick={() => setTodosAvisos(!todosAvisos)}
              >
                {todosAvisos ? 'Ver menos' : 'Ver todos'}
              </button>
            )}
          </div>
          {alertas.error && <Aviso>{alertas.error}</Aviso>}
          {alertas.cargando && !alertas.datos ? (
            <div className="esqueleto" style={{ height: 70 }} />
          ) : !avisos.length ? (
            <Vacio icono="check" pato>
              <strong>Todo en orden</strong>No hay nada que requiera tu atención.
            </Vacio>
          ) : (
            <div className="pila">
              {avisosVista.map((a) => (
                <div key={a.id} className={`alerta-fila ${a.kind === 'urgent' ? 'urgente' : ''}`}>
                  <span className="ico">
                    <Icono n={a.kind === 'urgent' ? 'alerta' : 'info'} size={19} />
                  </span>
                  <div className="info">
                    <strong>{a.title}</strong>
                    <div className="muted chico">
                      {a.detail}
                      {a.minutes ? ` · ${hace(a.minutes)}` : ''}
                    </div>
                  </div>
                  <span className="etiqueta">{a.category}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
