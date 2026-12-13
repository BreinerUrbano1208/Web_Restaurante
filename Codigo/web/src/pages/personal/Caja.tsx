import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { jornada } from '../../api/endpoints';
import type { Jornada, MetodoPago } from '../../api/types';
import { avisar, useConfirmar } from '../../components/Avisos';
import Icono, { type NombreIcono } from '../../components/Icono';
import { Aviso, Campo, CampoDinero, Cargando, Hoja } from '../../components/ui';
import { dinero, fecha, hora, PAGO } from '../../lib/format';
import { useAccion, useDatos } from '../../lib/hooks';
import { useNegocio } from '../../state/negocio';

const hoyISO = (delta = 0) => {
  const d = new Date(); d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const fechaDe = (iso: string) => { const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d); };
const diaLargo = (iso: string) => fechaDe(iso).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
const diaCorto = (iso: string) => fechaDe(iso).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });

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
  const [dia, setDia] = useState(hoyISO());
  const [verCierre, setVerCierre] = useState(false);
  const [cerrada, setCerrada] = useState<Jornada | null>(null);

  if (error && !datos) return <Aviso>{error}</Aviso>;
  if (cargando || !datos) return <Cargando />;
  const j = datos.open ? (datos as Jornada) : null;

  const abrir = (e: FormEvent) => {
    e.preventDefault();
    ejecutar(async () => {
      const nombreDia = diaLargo(dia);
      await jornada.abrir(Number(caja) || 0, [`Jornada del ${nombreDia}`, nota.trim()].filter(Boolean).join(' · '));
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
    ejecutar(async () => { setCerrada(await jornada.cerrar(clave)); setVerCierre(false); await recargar(); recargarNegocio(); });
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
        </div>}
      </div>

      {!j ? (
        <form className="abrir-jornada" onSubmit={abrir}>
          <span className="abrir-ico"><Icono n="llave" size={30} /></span>
          <h2>Abrir jornada</h2>
          <p className="muted">Elige el día, cuenta el dinero con el que empiezas y ábrela. Desde ese momento entran pedidos.</p>

          <div className="campo">
            <span className="campo-label">Día de la jornada</span>
            <div className="dias-jornada" role="radiogroup" aria-label="Día de la jornada">
              {[0, -1].map((d) => {
                const iso = hoyISO(d);
                return (
                  <button type="button" key={iso} role="radio" aria-checked={dia === iso} className={dia === iso ? 'sel' : ''} onClick={() => setDia(iso)}>
                    <strong>{d === 0 ? 'Hoy' : 'Ayer'}</strong><small>{diaCorto(iso)}</small>
                  </button>
                );
              })}
              <label className={`otro-dia ${dia !== hoyISO() && dia !== hoyISO(-1) ? 'sel' : ''}`}>
                <strong>Otro día</strong>
                <input type="date" value={dia} max={hoyISO(1)} onChange={(e) => e.target.value && setDia(e.target.value)} aria-label="Elegir otro día" />
              </label>
            </div>
            <span className="campo-ayuda">Útil si el turno empieza después de medianoche y pertenece al día anterior.</span>
          </div>

          <Campo label="Dinero inicial en caja"><CampoDinero valor={caja} cambiar={setCaja} /></Campo>
          <Campo label="Nota (opcional)"><input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={150} placeholder="Turno de la noche…" /></Campo>

          <div className="abrir-resumen">
            <span>Jornada del <strong>{diaLargo(dia)}</strong></span>
            <span>Caja inicial <strong>{dinero(Number(caja) || 0)}</strong></span>
          </div>
          <button className="btn btn-primario btn-grande btn-ancho" disabled={ocupado}><Icono n="check" size={18} /> {ocupado ? 'Abriendo…' : 'Abrir jornada'}</button>
        </form>
      ) : (
        <>
          {j.note && <p className="muted" style={{ marginTop: -8, marginBottom: 14 }}><Icono n="calendario" size={16} /> {j.note}</p>}
          {j.active > 0 && <Aviso tipo="info"><Icono n="info" size={18} /> Hay {j.active} pedidos sin terminar. Entrégalos o cancélalos antes de cerrar.</Aviso>}
          <ResumenJornada j={j} />

          <section className={`zona-cierre ${verCierre ? 'abierta' : ''}`}>
            <button type="button" className="zona-cierre-titulo" onClick={() => setVerCierre(!verCierre)} aria-expanded={verCierre}>
              <span className="hoja-ico tono-ico-peligro"><Icono n="alerta" size={18} /></span>
              <span><strong>Cierre de caja</strong><small>Solo al terminar el turno. Pide tu contraseña.</small></span>
              <Icono n="abajo" size={18} />
            </button>
            {verCierre && (
              <div className="zona-cierre-cuerpo">
                <p className="muted">Al cerrar, los clientes ya no podrán pedir y verás el resumen final de ventas. Esta acción no se puede deshacer.</p>
                <button className="btn btn-peligro" onClick={cerrar} disabled={ocupado}><Icono n="llave" size={18} /> Cerrar jornada</button>
              </div>
            )}
          </section>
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
