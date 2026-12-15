import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { salon } from '../../api/endpoints';
import type { MetodoPago } from '../../api/types';
import { avisar } from '../../components/Avisos';
import Icono, { type NombreIcono } from '../../components/Icono';
import PedidoCard from '../../components/PedidoCard';
import TomarPedido from '../../components/TomarPedido';
import { Aviso, Hoja, Opcion, Vacio } from '../../components/ui';
import { dinero, hora, METODOS, PAGO } from '../../lib/format';
import { useAccion, useDatos } from '../../lib/hooks';
import { esAgregado } from '../../lib/mesas';
import { useNegocio } from '../../state/negocio';

const ICONO_PAGO: Record<MetodoPago, NombreIcono> = { EFECTIVO: 'billete', TARJETA: 'tarjeta', NEQUI: 'celular', DAVIPLATA: 'celular', BREB: 'celular' };

// Cuenta de una mesa (TablesScreens.kt): ver pedidos, cargar productos y cobrar.
export default function MesaCuenta() {
  const n = Number(useParams().numero);
  const { datos: cuenta, error, cargando, recargar } = useDatos(() => salon.cuenta(n), 8000, [n]);
  const [agregar, setAgregar] = useState(false);
  const [facturar, setFacturar] = useState(false);

  if (error && !cuenta) return <Aviso>{error}</Aviso>;
  if (cargando || !cuenta) return <div className="esqueleto" style={{ height: 300 }} />;

  const datos = [cuenta.zone, cuenta.capacity && `${cuenta.capacity} personas`, cuenta.waiter && `Mesero: ${cuenta.waiter}`,
    cuenta.openedAt && `Abierta desde ${hora(cuenta.openedAt)}`].filter(Boolean).join(' · ');

  return (
    <>
      <Link to="/salon" className="btn btn-texto" style={{ marginBottom: 8, paddingLeft: 0 }}><Icono n="atras" size={18} /> Salón</Link>
      <div className="saludo">
        <div>
          <span className={`punto ${cuenta.orders.length ? 'cerrado' : 'abierto'}`}>{cuenta.orders.length ? 'Ocupada' : 'Libre'}</span>
          <h1 style={{ marginTop: 8 }}>Mesa {n}</h1>
          {datos && <p className="muted">{datos}</p>}
        </div>
        <div className="encabezado-acciones">
          <button className="btn btn-suave btn-grande" onClick={() => setAgregar(true)}><Icono n="mas" size={18} /> Agregar productos</button>
          <button className="btn btn-primario btn-grande" disabled={!cuenta.orders.length} onClick={() => setFacturar(true)}><Icono n="cuenta" size={18} /> Cobrar {dinero(cuenta.total)}</button>
        </div>
      </div>

      <div className="grid-2">
        <div>
          {cuenta.orders.length === 0 ? (
            <Vacio icono="mesa"><strong>La mesa no tiene pedidos</strong><button className="btn btn-primario" onClick={() => setAgregar(true)}>Tomar el pedido</button></Vacio>
          ) : (
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
              {cuenta.orders.map((p) => <PedidoCard key={p.id} p={p} mostrarCliente={false} agregado={esAgregado(p, cuenta.orders)} />)}
            </div>
          )}
        </div>
        <aside className="resumen-pedido">
          <div className="mi-pedido-cabeza"><h2>Cuenta</h2><span className="muted chico">{cuenta.orders.length} pedidos</span></div>
          <div className="resumen-filas">
            <div className="linea"><span className="muted">Subtotal</span><span>{dinero(cuenta.subtotal)}</span></div>
            {cuenta.inc > 0 && <div className="linea"><span className="muted">Impuesto al consumo</span><span>{dinero(cuenta.inc)}</span></div>}
            <hr className="separador" />
            <div className="linea"><span className="muted">Total</span><span className="total">{dinero(cuenta.total)}</span></div>
            {cuenta.suggestedTip > 0 && <div className="resumen-dato"><Icono n="info" size={16} />Propina sugerida {cuenta.tipRate}% (voluntaria): {dinero(cuenta.suggestedTip)}</div>}
          </div>
        </aside>
      </div>

      {agregar && <TomarPedido destino={{ tipo: 'mesa', mesa: n }} cerrar={() => setAgregar(false)} listo={() => { setAgregar(false); recargar(); }} />}
      {facturar && (
        <Facturar mesa={n} total={cuenta.total} subtotal={cuenta.subtotal} propina={cuenta.suggestedTip}
          cerrar={() => setFacturar(false)} listo={() => { setFacturar(false); recargar(); }} />
      )}
    </>
  );
}

function Facturar({ mesa, total, subtotal, propina, cerrar, listo }: {
  mesa: number; total: number; subtotal: number; propina: number; cerrar: () => void; listo: () => void;
}) {
  const { negocio } = useNegocio();
  const medios = negocio?.paymentMethods?.length ? negocio.paymentMethods : METODOS;
  const [pago, setPago] = useState<MetodoPago>(medios[0]);
  const maxTip = Math.floor(subtotal * 0.1);
  // Siempre empieza sin propina: solo se suma si el cliente la acepta y el cajero la elige.
  const [tip, setTip] = useState(0);
  const [verPropina, setVerPropina] = useState(false);
  const botonPropina = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();
  useEffect(() => { if (!medios.includes(pago)) setPago(medios[0]); }, [medios, pago]);
  const opciones = [{ t: 'Sin propina', v: 0 }, { t: '5 %', v: Math.round(subtotal * 0.05) }, { t: '10 %', v: maxTip }];
  // Si el negocio sugiere otro porcentaje (por ejemplo 8 %), también se puede elegir.
  const sugerida = Math.min(maxTip, Math.round(propina));
  if (sugerida > 0 && !opciones.some((o) => o.v === sugerida)) opciones.push({ t: 'Sugerida', v: sugerida });
  opciones.sort((a, b) => a.v - b.v);
  const elegida = opciones.find((o) => o.v === tip) ?? opciones[0];

  return (
    <Hoja titulo={`Cobrar mesa ${mesa}`} icono="cuenta" tono="ok" cerrar={cerrar}
      pie={<button className="btn btn-primario btn-grande" disabled={ocupado}
        onClick={() => ejecutar(async () => {
          const r = await salon.facturar(mesa, pago, tip);
          avisar(`Mesa ${mesa} cobrada: ${dinero(r.total)} en ${PAGO[r.paymentMethod]}. Quedó libre.`);
          listo();
        }, setError)}>
        <Icono n="check" size={18} /> Confirmar pago · {dinero(total + tip)}
      </button>}>
      <div className="form">
        <div>
          <span className="campo-label">¿Cómo paga?</span>
          <div className="opciones" style={{ marginTop: 8 }}>
            {medios.map((m) => <Opcion key={m} icono={ICONO_PAGO[m]} titulo={PAGO[m]} sel={pago === m} onClick={() => setPago(m)} />)}
          </div>
        </div>
        <div>
          <span className="campo-label" id="propina-titulo">Propina voluntaria (la decide el cliente)</span>
          <div className={`propina ${verPropina ? 'abierta' : ''}`}>
            <button ref={botonPropina} type="button" className="propina-actual" id="propina-actual" aria-expanded={verPropina}
              aria-labelledby="propina-titulo propina-actual" onClick={() => setVerPropina(!verPropina)}>
              <strong>{elegida.t}</strong><span>{dinero(tip)}</span><Icono n="abajo" size={16} />
            </button>
            {/* Siempre está montada para que abra y cierre con la misma suavidad; cerrada no recibe foco ni clics. */}
            <div className="propina-pliegue" inert={!verPropina}>
              <div className="propina-lista" role="group" aria-labelledby="propina-titulo">
                {opciones.map((o) => (
                  <button key={o.t} type="button" aria-pressed={o === elegida} className={o === elegida ? 'sel' : ''}
                    onClick={() => { setTip(o.v); setVerPropina(false); botonPropina.current?.focus(); }}>
                    <strong>{o.t}</strong><span>{dinero(o.v)}</span>{o === elegida && <Icono n="check" size={18} />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className="gran-total"><span className="muted">A cobrar</span><strong>{dinero(total + tip)}</strong></div>
        {error && <Aviso>{error}</Aviso>}
      </div>
    </Hoja>
  );
}
