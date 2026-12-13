import { useEffect, useState, type FormEvent } from 'react';
import { admin } from '../../api/endpoints';
import type { MetodoPago, NegocioAdmin } from '../../api/types';
import { Aviso, Campo, Cargando, Encabezado, Interruptor } from '../../components/ui';
import { METODOS, PAGO } from '../../lib/format';
import { useAccion, useDatos } from '../../lib/hooks';
import { useNegocio } from '../../state/negocio';

const MENSAJES: Record<string, string> = {
  ready: 'Pedido listo para recoger', onTheWay: 'Domicilio en camino', favor: 'Producto agotado', reservation: 'Reserva confirmada',
};

// Datos del negocio, impuestos, medios de pago y mensajes (AdminBusiness.kt).
export default function Negocio() {
  const { datos, error, cargando } = useDatos(admin.negocio);
  const { recargar } = useNegocio();
  const [f, setF] = useState<NegocioAdmin | null>(null);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; t: string } | null>(null);
  const { ocupado, ejecutar } = useAccion();

  useEffect(() => { if (datos) setF({ ...datos, info: { ...datos.info, whatsapp: datos.info.whatsapp.replace(/^57/, '') } }); }, [datos]);

  if (error) return <Aviso>{error}</Aviso>;
  if (cargando || !f) return <Cargando />;

  const info = (k: keyof NegocioAdmin['info']) => (e: { target: { value: string } }) => setF({ ...f, info: { ...f.info, [k]: e.target.value } });
  const toggleMedio = (m: MetodoPago) => setF({ ...f, paymentMethods: f.paymentMethods.includes(m) ? f.paymentMethods.filter((x) => x !== m) : [...f.paymentMethods, m] });

  const guardar = (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    ejecutar(async () => {
      const r = await admin.guardarNegocio({ ...f, taxes: { ...f.taxes, incRate: Number(f.taxes.incRate), tipRate: Number(f.taxes.tipRate) } });
      setF({ ...r, info: { ...r.info, whatsapp: r.info.whatsapp.replace(/^57/, '') } });
      setMsg({ tipo: 'ok', t: 'Cambios guardados.' });
      recargar();
    }, (t) => setMsg({ tipo: 'error', t }));
  };

  return (
    <>
      <Encabezado titulo="Mi negocio" />
      <form className="pila" style={{ maxWidth: 760 }} onSubmit={guardar}>
        <section className="tarjeta-blanca form">
          <h2>Datos del restaurante</h2>
          <div className="fila">
            <Campo label="Nombre"><input value={f.info.name} onChange={info('name')} required minLength={2} /></Campo>
            <Campo label="Ciudad"><input value={f.info.city} onChange={info('city')} /></Campo>
          </div>
          <div className="fila">
            <Campo label="WhatsApp"><input value={f.info.whatsapp} onChange={info('whatsapp')} inputMode="tel" /></Campo>
            <Campo label="Horario"><input value={f.info.hours} onChange={info('hours')} placeholder="Lun a Sáb 11am - 10pm" /></Campo>
            <Campo label="Hora de cierre"><input value={f.info.closeTime} onChange={info('closeTime')} placeholder="10:00 pm" /></Campo>
          </div>
        </section>

        <section className="tarjeta-blanca form">
          <h2>Impuestos y propina</h2>
          <Interruptor on={f.taxes.incEnabled} label={"Cobrar impuesto al consumo (INC)"} cambiar={(v) => setF({ ...f, taxes: { ...f.taxes, incEnabled: v } })} />
          {f.taxes.incEnabled && <Campo label="Tarifa INC (%)"><input type="number" min={0} max={30} value={f.taxes.incRate} onChange={(e) => setF({ ...f, taxes: { ...f.taxes, incRate: e.target.value as unknown as number } })} /></Campo>}
          <Interruptor on={f.taxes.tipEnabled} label={"Sugerir propina voluntaria"} cambiar={(v) => setF({ ...f, taxes: { ...f.taxes, tipEnabled: v } })} />
          {f.taxes.tipEnabled && <Campo label="Propina sugerida (%)" ayuda="Máximo 10 %."><input type="number" min={0} max={10} value={f.taxes.tipRate} onChange={(e) => setF({ ...f, taxes: { ...f.taxes, tipRate: e.target.value as unknown as number } })} /></Campo>}
        </section>

        <section className="tarjeta-blanca form">
          <h2>Medios de pago</h2>
          <div className="segmentos">
            {METODOS.map((m) => <button type="button" key={m} className={f.paymentMethods.includes(m) ? 'sel' : ''} onClick={() => toggleMedio(m)}>{PAGO[m]}</button>)}
          </div>
        </section>

        <section className="tarjeta-blanca form">
          <h2>Mensajes para clientes</h2>
          <p className="muted chico">Puedes usar {'{nombre}'}, {'{n}'}, {'{fecha}'} y {'{hora}'}.</p>
          {Object.keys(f.messages).map((k) => (
            <Campo key={k} label={MENSAJES[k] ?? k}>
              <textarea value={f.messages[k]} onChange={(e) => setF({ ...f, messages: { ...f.messages, [k]: e.target.value } })} maxLength={300} />
            </Campo>
          ))}
        </section>

        {msg && <Aviso tipo={msg.tipo}>{msg.t}</Aviso>}
        <button className="btn btn-primario" disabled={ocupado} style={{ alignSelf: 'flex-end' }}>Guardar cambios</button>
      </form>
    </>
  );
}
