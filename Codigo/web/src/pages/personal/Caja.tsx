import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { jornada } from '../../api/endpoints';
import type { Jornada, MetodoPago } from '../../api/types';
import { avisar, useConfirmar } from '../../components/Avisos';
import Icono, { type NombreIcono } from '../../components/Icono';
import { Aviso, Campo, Cargando, Hoja } from '../../components/ui';
import { dinero, fecha, hora, PAGO } from '../../lib/format';
import { useAccion, useDatos } from '../../lib/hooks';
import { useNegocio } from '../../state/negocio';

const ICONO_PAGO: Record<MetodoPago, NombreIcono> = { EFECTIVO: 'billete', TARJETA: 'tarjeta', NEQUI: 'celular', DAVIPLATA: 'celular', BREB: 'celular' };

export function ResumenJornada({ j }: { j: Jornada }) {
  const max = Math.max(1, ...(j.byMethod ?? []).map((m) => m.total));
  return (
    <>
      <div className="stats">
        <div className="stat"><span>Ventas</span><strong>{dinero(j.total)}</strong></div>
        <div className="stat"><span>Pedidos entregados</span><strong>{j.orders}</strong></div>
        <div className="stat"><span>Ticket promedio</span><strong>{dinero(j.averageTicket)}</strong></div>
        <div className="stat"><span>Cancelados</span><strong>{j.cancelled}</strong></div>
      </div>
      <div className="tarjeta-blanca pila" style={{ borderRadius: 22 }}>
        <h3>Por forma de pago</h3>
        {(j.byMethod ?? []).length === 0 && <p className="muted">Todavía no hay ventas en esta jornada.</p>}
        {(j.byMethod ?? []).map((m) => (
          <div key={m.method} className="pila" style={{ gap: 6 }}>
            <div className="linea"><span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Icono n={ICONO_PAGO[m.method]} size={18} /> {PAGO[m.method]} <span className="muted chico">({m.orders})</span></span><strong>{dinero(m.total)}</strong></div>
            <div style={{ height: 8, borderRadius: 99, background: 'var(--hundido)', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${(m.total / max) * 100}%`, borderRadius: 99, background: 'var(--marca)', transition: 'width .8s var(--salida)' }} />
            </div>
          </div>
        ))}
        <div className="linea muted chico"><span>Caja inicial</span><span>{dinero(j.openingCash)}</span></div>
      </div>
    </>
  );
}

// Jornada (JornadaRepository.kt): abrir el turno y hacer el cierre de caja.
export default function Caja() {
  const { datos, error, cargando, recargar } = useDatos(jornada.resumen, 15_000);
  const { recargar: recargarNegocio } = useNegocio();
  const { ocupado, ejecutar } = useAccion();
  const confirmar = useConfirmar();
  const [caja, setCaja] = useState('');
  const [nota, setNota] = useState('');
  const [cerrada, setCerrada] = useState<Jornada | null>(null);

  if (error && !datos) return <Aviso>{error}</Aviso>;
  if (cargando || !datos) return <Cargando />;
  const j = datos.open ? (datos as Jornada) : null;

  const abrir = (e: FormEvent) => {
    e.preventDefault();
    ejecutar(async () => {
      await jornada.abrir(Number(caja) || 0, nota);
      setCerrada(null); await recargar(); recargarNegocio();
      avisar('¡Jornada abierta! Ya pueden entrar pedidos');
    });
  };

  const cerrar = async () => {
    const clave = await confirmar({
      titulo: '¿Cerrar la jornada?', peligro: true, icono: 'llave', boton: 'Cerrar y ver el cierre',
      texto: j && j.active > 0
        ? `Ojo: hay ${j.active} pedidos sin terminar. Los clientes ya no podrán pedir.`
        : 'Los clientes ya no podrán hacer pedidos hasta que la vuelvas a abrir.',
      campo: { label: 'Confirma con tu contraseña', tipo: 'password', requerido: true },
    });
    if (typeof clave !== 'string') return;
    ejecutar(async () => { setCerrada(await jornada.cerrar(clave)); await recargar(); recargarNegocio(); });
  };

  return (
    <>
      <div className="saludo">
        <div>
          <span className={`punto ${j ? 'abierto' : 'cerrado'}`}>{j ? 'Jornada abierta' : 'Jornada cerrada'}</span>
          <h1 style={{ marginTop: 10 }}>Caja</h1>
          <p className="muted">{j ? `Abierta por ${j.openedBy} desde ${fecha(j.openedAt)}` : 'Abre la jornada para empezar a recibir pedidos.'}</p>
        </div>
        {j && <div className="encabezado-acciones">
          <Link to="/pedidos" className="btn btn-borde"><Icono n="bolsa" size={18} /> Ver pedidos</Link>
          <button className="btn btn-peligro" onClick={cerrar} disabled={ocupado}><Icono n="llave" size={18} /> Cerrar jornada</button>
        </div>}
      </div>

      {!j ? (
        <form className="paso-panel form" style={{ maxWidth: 520 }} onSubmit={abrir}>
          <span className="hoja-ico tono-ico-ok"><Icono n="billete" size={22} /></span>
          <h2>Abrir jornada</h2>
          <p className="muted" style={{ marginTop: -8 }}>Cuenta el dinero con el que empiezas y ábrela.</p>
          <Campo label="Dinero inicial en caja"><input type="number" min={0} inputMode="numeric" placeholder="0" value={caja} onChange={(e) => setCaja(e.target.value)} /></Campo>
          <Campo label="Nota (opcional)"><input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={200} placeholder="Turno de la noche…" /></Campo>
          <button className="btn btn-primario btn-grande" disabled={ocupado}><Icono n="check" size={18} /> Abrir jornada</button>
        </form>
      ) : (
        <>
          {j.active > 0 && <Aviso tipo="info"><Icono n="info" size={18} /> Hay {j.active} pedidos sin terminar. Entrégalos o cancélalos antes de cerrar.</Aviso>}
          <ResumenJornada j={j} />
        </>
      )}

      {cerrada && (
        <Hoja titulo="Cierre de caja" icono="check" tono="ok" ancha cerrar={() => setCerrada(null)}
          sub={`${fecha(cerrada.openedAt)} – ${cerrada.closedAt ? hora(cerrada.closedAt) : 'ahora'}`}
          pie={<button className="btn btn-primario" onClick={() => setCerrada(null)}>Listo</button>}>
          <ResumenJornada j={cerrada} />
        </Hoja>
      )}
    </>
  );
}
