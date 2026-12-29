import { Link, useNavigate } from 'react-router-dom';
import { admin, pedidos, salon } from '../../../modelo/api/endpoints';
import { avisar } from '../../componentes/comunes/Avisos';
import GrupoMesa from '../../componentes/mesas/GrupoMesa';
import Icono from '../../componentes/comunes/Icono';
import { Aviso, Vacio } from '../../componentes/comunes/ui';
import { dinero, hace } from '../../../modelo/reglas/format';
import { agrupar } from '../../../modelo/reglas/mesas';
import { resumir } from '../../../modelo/reglas/juntarItems';
import { useAccion, useAvisoNuevos, useDatos } from '../../../controlador/hooks/hooks';
import { useNegocio } from '../../../controlador/estado/negocio';
import { useSesion } from '../../../controlador/estado/sesion';

// "Mi salón" (StaffSalon.kt): lo urgente arriba (llamados y platos listos) y el mapa de mesas abajo.
export default function Salon() {
  const { rol, sesion } = useSesion();
  const { negocio } = useNegocio();
  const miId = sesion?.user?.id ?? null;
  // Todas las mesas del local (no solo las asignadas), con su mesero.
  const todas = useDatos(admin.mesas, 6000);
  // Para llevar y domicilios: los pedidos activos que no son de mesa.
  const activos = useDatos(() => pedidos.activos(), 6000);
  const ir = useNavigate();
  const { datos, error, cargando, recargar } = useDatos(salon.panel, 6000);
  const { ocupado, ejecutar } = useAccion();
  // El pitido queda solo para los llamados de mesa; los pedidos suenan desde vista/componentes/comunes/Sonidos.tsx.
  useAvisoNuevos(datos?.calls.map((c) => c.id));

  if (error && !datos) return <Aviso>{error}</Aviso>;

  if (cargando || !datos) {
    return (
      <div className="pila">
        {[0, 1].map((i) => (
          <div key={i} className="esqueleto" style={{ height: 160 }} />
        ))}
      </div>
    );
  }

  if (negocio && !negocio.open) {
    return (
      <>
        <div className="encabezado">
          <div>
            <h1>{rol === 'mesero' ? 'Mis mesas' : 'Mesas'}</h1>
          </div>
        </div>
        <div className="jornada-cerrada" role="status">
          <span className="ico">
            <Icono n="llave" size={30} />
          </span>
          <h2>La jornada aún está cerrada</h2>
          <p className="muted">
            Cuando el cajero o el administrador abra la jornada, aquí verás todas las mesas del
            local: las libres, las ocupadas y las que te llaman.
          </p>
          <span className="punto cerrado">Esperando apertura</span>
        </div>
      </>
    );
  }

  const llaman = new Set(datos.calls.map((c) => c.table));
  const sirven = new Set(datos.toServe.map((s) => s.table));
  const listaMesas = todas.datos ?? datos.tables;
  const ocupadas = listaMesas.filter((t) => t.occupied).length;
  // El servidor los manda del más viejo al más nuevo; aquí el que acaba de salir va primero.
  const porServir = [...datos.toServe].reverse();

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>{rol === 'mesero' ? 'Mis mesas' : 'Mesas'}</h1>
          <p className="sub">
            Se actualiza solo. Suena cuando una mesa llama o un plato está listo.
          </p>
        </div>
      </div>

      {/* Las cifras van pequeñas a un lado (en el celular, una fila corta) para dejar el espacio a las mesas. */}
      <div className="salon-layout">
        <aside className="salon-cifras" aria-label="Resumen">
          <div className="salon-cifra">
            <span>Ocupadas</span>
            <strong>
              {ocupadas}/{listaMesas.length}
            </strong>
          </div>
          <div className={`salon-cifra ${datos.calls.length ? 'alerta' : ''}`}>
            <span>Llamando</span>
            <strong>{datos.calls.length}</strong>
          </div>
          <div className={`salon-cifra ${datos.toServe.length ? 'listo' : ''}`}>
            <span>Por servir</span>
            <strong>{datos.toServe.length}</strong>
          </div>
          <div className="salon-cifra">
            <span>Llevar y domi</span>
            <strong>{datos.pickupAndDelivery}</strong>
          </div>
        </aside>
        <div className="salon-principal">
          {activos.error && !activos.datos && (
            <Aviso>No pudimos cargar los pedidos para llevar y domicilios. {activos.error}</Aviso>
          )}
          {/* Para llevar y domicilios: un botón grande cada uno que abre su propia pantalla. */}
          <div className="fuera-accesos">
            {(['recoger', 'domicilio'] as const).map((t) => {
              const n = activos.datos?.filter((p) => p.type === t).length;
              const porCobrar = activos.datos?.filter((p) => p.type === t && !p.paid).length ?? 0;

              return (
                <Link key={t} to={`/fuera/${t}`} className={`fuera-acceso fuera-acceso-${t}`}>
                  <span className={`fuera-ico fuera-ico-${t}`}>
                    <Icono n={t === 'domicilio' ? 'moto' : 'bolsa'} size={24} />
                  </span>
                  <span className="fuera-acceso-texto">
                    <strong>{t === 'domicilio' ? 'Domicilios' : 'Para llevar'}</strong>
                    <small>
                      {n == null
                        ? 'Cargando…'
                        : n === 0
                          ? 'Sin pedidos activos'
                          : `${n} ${n === 1 ? 'activo' : 'activos'}${porCobrar ? ` · ${porCobrar} por cobrar` : ''}`}
                    </small>
                  </span>
                  {!!n && <span className="cuenta">{n}</span>}
                  <Icono n="chevron" size={20} />
                </Link>
              );
            })}
          </div>

          {datos.calls.length > 0 && (
            <>
              <h2 className="titulo-seccion" style={{ marginTop: 8 }}>
                Te están llamando <span className="cuenta">{datos.calls.length}</span>
              </h2>
              <div
                className="grid"
                style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))' }}
              >
                {datos.calls.map((c) => (
                  <div key={c.id} className={`llamado ${c.minutes > 3 ? 'urgente' : ''}`}>
                    <span className="ico">
                      <Icono n={c.type === 'cuenta' ? 'cuenta' : 'campana'} size={22} />
                    </span>
                    <div className="info">
                      <h3>Mesa {c.table}</h3>
                      <span className={c.minutes > 3 ? 'tarde chico' : 'muted chico'}>
                        {c.type === 'cuenta'
                          ? `Pide la cuenta${c.total != null ? ` · ${dinero(c.total)}` : ''}`
                          : 'Llama al mesero'}{' '}
                        · {hace(c.minutes)}
                      </span>
                    </div>
                    {c.type === 'cuenta' ? (
                      <button
                        className="btn btn-primario btn-chico"
                        onClick={() => ir(`/mesa/${c.table}`)}
                      >
                        Cobrar
                      </button>
                    ) : (
                      <button
                        className="btn btn-primario btn-chico"
                        disabled={ocupado}
                        onClick={() =>
                          ejecutar(async () => {
                            await salon.atenderLlamado(c.id);
                            await recargar();
                            avisar(`Mesa ${c.table} atendida`);
                          })
                        }
                      >
                        Voy
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {datos.toServe.length > 0 && (
            <>
              <h2 className="titulo-seccion">
                Listos para servir <span className="cuenta">{datos.toServe.length}</span>
              </h2>
              <div
                className="grid"
                style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}
              >
                {agrupar(porServir, (s) => String(s.table)).map((g) => (
                  <GrupoMesa
                    key={g[0].orderId}
                    mesa={g[0].table}
                    cuantos={g.length}
                    completa={!datos.coming.some((c) => c.table === g[0].table)}
                  >
                    {g.map((s) => {
                      const falta = datos.coming.filter((c) => c.table === s.table);

                      return (
                        <div key={s.orderId} className={`pedido ${s.added ? 'agregado' : ''}`}>
                          {s.added && (
                            <span className="sello-agregado">
                              <Icono n="mas" size={14} /> Agregado a la mesa {s.table}
                            </span>
                          )}
                          <div className="pedido-cabeza">
                            <span className="pedido-num">Mesa {s.table}</span>
                            <span className="badge estado-LISTO">Listo {hace(s.minutes)}</span>
                          </div>
                          <ul className="items">
                            {resumir(s.items).map((it, i) => (
                              <li key={i}>
                                <span className="cant">{it.quantity}×</span>
                                {it.name}
                              </li>
                            ))}
                          </ul>
                          {falta.length > 0 && (
                            <div className="tambien-mesa">
                              <span>Aún falta en cocina:</span>
                              <div>
                                {resumir(falta.flatMap((c) => c.items))
                                  .map((i) => `${i.quantity}× ${i.name}`)
                                  .join(', ')}
                              </div>
                            </div>
                          )}
                          <button
                            className="btn btn-primario btn-siguiente"
                            disabled={ocupado}
                            onClick={() =>
                              ejecutar(async () => {
                                await pedidos.servido(s.orderId);
                                await recargar();
                                avisar(`Mesa ${s.table} servida`);
                              })
                            }
                          >
                            <Icono n="check" size={18} /> Ya lo serví
                          </button>
                        </div>
                      );
                    })}
                  </GrupoMesa>
                ))}
              </div>
            </>
          )}

          <div className="linea salon-mesas-cabeza">
            <h2 className="titulo-seccion">Mesas</h2>
            <div className="leyenda">
              <span>
                <i style={{ background: 'var(--ok-suave)' }} />
                Libre
              </span>
              <span>
                <i style={{ background: 'var(--coral-suave)' }} />
                Ocupada
              </span>
              <span>
                <i style={{ background: 'var(--coral)' }} />
                Llamando
              </span>
              <span>
                <i style={{ background: 'var(--ok)' }} />
                Plato listo
              </span>
            </div>
          </div>
          {(() => {
            const lista = todas.datos ?? [];

            if (!todas.datos && todas.cargando)
              return <div className="esqueleto" style={{ height: 160 }} />;

            if (!lista.length)
              return (
                <Vacio icono="mesa">
                  Todavía no hay mesas creadas. El administrador las crea en Admin → Mesas.
                </Vacio>
              );

            const libres = lista.filter((t) => !t.occupied).length;

            return (
              <>
                <p className="muted chico" style={{ margin: '-6px 0 12px' }}>
                  {libres} libres · {lista.length - libres} ocupadas · {lista.length} en total
                </p>
                <div className="mapa-mesas">
                  {lista.map((t) => {
                    const mia = miId != null && t.waiterId === miId;

                    return (
                      <button
                        key={t.number}
                        className={`mesa-tarjeta ${t.occupied ? 'ocupada' : ''} ${llaman.has(t.number) ? 'llama' : ''} ${mia ? 'mia' : ''}`}
                        onClick={() => ir(`/mesa/${t.number}`)}
                        aria-label={`Mesa ${t.number}, ${t.occupied ? 'ocupada' : 'libre'}${mia ? ', asignada a ti' : ''}`}
                      >
                        <span className="marcas">
                          {llaman.has(t.number) && (
                            <span className="marca-llama" title="Está llamando">
                              <Icono n="campana" size={14} />
                            </span>
                          )}
                          {sirven.has(t.number) && (
                            <span className="marca-sirve" title="Plato listo">
                              <Icono n="check" size={14} />
                            </span>
                          )}
                        </span>
                        {mia && <span className="marca-mia">Tuya</span>}
                        <strong>{t.number}</strong>
                        <span className="muted chico">{t.zone ?? `${t.capacity} personas`}</span>
                        <span className="estado-mesa">{t.occupied ? 'Ocupada' : 'Libre'}</span>
                        {t.waiterName && !mia && (
                          <span className="muted chico mesero-mesa">{t.waiterName}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </div>
      </div>
    </>
  );
}
