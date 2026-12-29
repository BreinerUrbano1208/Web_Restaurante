import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { jornada } from '../../../modelo/api/endpoints';
import type { Jornada, MetodoPago } from '../../../modelo/api/types';
import { avisar, useConfirmar } from '../../componentes/comunes/Avisos';
import Icono, { type NombreIcono } from '../../componentes/comunes/Icono';
import { Aviso, Campo, CampoDinero, Cargando, Clave, Hoja } from '../../componentes/comunes/ui';
import { cuentasDe } from '../../../modelo/reglas/caja';
import { dinero, diaLargo, fecha, hora, PAGO } from '../../../modelo/reglas/format';
import { useAccion, useDatos } from '../../../controlador/hooks/hooks';
import { useNegocio } from '../../../controlador/estado/negocio';
import { useSesion } from '../../../controlador/estado/sesion';

const ROL: Record<string, string> = { cajero: 'Cajero', admin: 'Administrador' };

export const quienAbrio = (j: Jornada) => {
  const rol = ROL[j.openedBy] ?? j.openedBy;

  return j.openedByName && j.openedByName !== rol
    ? `${j.openedByName} (${rol.toLowerCase()})`
    : rol;
};

// Reloj que se actualiza cada 30 s, para que la fecha mostrada siempre sea la de hoy.
function useAhora() {
  const [ahora, setAhora] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  return ahora;
}

const ICONO_PAGO: Record<MetodoPago, NombreIcono> = {
  EFECTIVO: 'billete',
  TARJETA: 'tarjeta',
  NEQUI: 'celular',
  DAVIPLATA: 'celular',
  BREB: 'celular',
};

export function ResumenJornada({ j }: { j: Jornada }) {
  const max = Math.max(1, ...(j.byMethod ?? []).map((m) => m.total));
  const { propinas, impuesto, domicilios, total: totalCaja, enEfectivo } = cuentasDe(j);

  return (
    <>
      <div className="stats">
        <div className="stat">
          <span>Ventas</span>
          <strong>{dinero(j.total)}</strong>
        </div>
        <div className="stat">
          <span>Propinas</span>
          <strong>{dinero(propinas)}</strong>
        </div>
        <div className="stat">
          <span>Pedidos entregados</span>
          <strong>{j.orders}</strong>
        </div>
        <div className="stat">
          <span>Promedio por pedido</span>
          <strong>{dinero(j.averageTicket)}</strong>
        </div>
        <div className="stat">
          <span>Cancelados</span>
          <strong>{j.cancelled}</strong>
        </div>
      </div>
      <div className="tarjeta-blanca pila" style={{ borderRadius: 22 }}>
        <h3>Por forma de pago</h3>
        {(j.byMethod ?? []).length === 0 && (
          <p className="muted">Todavía no hay ventas en esta jornada.</p>
        )}
        {(j.byMethod ?? []).map((m) => (
          <div key={m.method} className="pila" style={{ gap: 6 }}>
            <div className="linea">
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <Icono n={ICONO_PAGO[m.method]} size={18} /> {PAGO[m.method]}{' '}
                <span className="muted chico">({m.orders})</span>
              </span>
              <strong>{dinero(m.total)}</strong>
            </div>
            <div
              style={{
                height: 8,
                borderRadius: 99,
                background: 'var(--hundido)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${(m.total / max) * 100}%`,
                  borderRadius: 99,
                  background: 'var(--marca)',
                  transition: 'width .8s var(--salida)',
                }}
              />
            </div>
          </div>
        ))}
        <div className="caja-suma">
          <div className="linea">
            <span>Ventas (todos los pagos)</span>
            <span>{dinero(j.total)}</span>
          </div>
          <div className="linea">
            <span>Propinas</span>
            <span>{dinero(propinas)}</span>
          </div>
          {impuesto > 0 && (
            <div className="linea">
              <span>Impuesto al consumo</span>
              <span>{dinero(impuesto)}</span>
            </div>
          )}
          <div className="linea">
            <span>Base de caja</span>
            <span>{dinero(j.openingCash)}</span>
          </div>
          <div className="linea caja-total">
            <strong>Total</strong>
            <strong>{dinero(totalCaja)}</strong>
          </div>
          <div className="linea muted chico">
            <span>De ese total, en efectivo</span>
            <span>{dinero(enEfectivo)}</span>
          </div>
          {domicilios > 0 && (
            <div className="linea muted chico caja-aparte">
              <span>
                Domicilios pagados por transferencia <b>(no suman: son del domiciliario)</b>
              </span>
              <span>{dinero(domicilios)}</span>
            </div>
          )}
        </div>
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
  const { sesion } = useSesion();
  const ahora = useAhora();
  const [caja, setCaja] = useState('');
  const [nota, setNota] = useState('');
  const [clave, setClave] = useState('');
  const [verCierre, setVerCierre] = useState(false);
  const [cerrada, setCerrada] = useState<Jornada | null>(null);

  if (error && !datos) return <Aviso>{error}</Aviso>;
  if (cargando || !datos) return <Cargando />;
  const j = datos.open ? (datos as Jornada) : null;

  const abrir = (e: FormEvent) => {
    e.preventDefault();

    ejecutar(async () => {
      await jornada.abrir(Number(caja) || 0, nota.trim(), clave);
      setClave('');
      setNota('');
      setCaja('');
      setCerrada(null);
      await recargar();
      recargarNegocio();
      avisar('¡Jornada abierta! Ya pueden entrar pedidos');
    });
  };

  const cerrar = async () => {
    const clave = await confirmar({
      titulo: '¿Cerrar la jornada?',
      peligro: true,
      icono: 'llave',
      boton: 'Cerrar y ver el cierre',
      texto:
        j && j.active > 0
          ? `Ojo: hay ${j.active} pedidos sin terminar. Los clientes ya no podrán pedir.`
          : 'Los clientes ya no podrán hacer pedidos hasta que la vuelvas a abrir.',
      campo: { label: 'Confirma con tu contraseña', tipo: 'password', requerido: true },
    });
    if (typeof clave !== 'string') return;

    ejecutar(async () => {
      setCerrada(await jornada.cerrar(clave));
      setVerCierre(false);
      await recargar();
      recargarNegocio();
    });
  };

  return (
    <>
      <div className="saludo">
        <div>
          <span className={`punto ${j ? 'abierto' : 'cerrado'}`}>
            {j ? 'Jornada abierta' : 'Jornada cerrada'}
          </span>
          <h1 style={{ marginTop: 10 }}>Caja</h1>
          {j ? (
            <p className="caja-abierta-por">
              <Icono n="llave" size={16} /> Caja abierta por <strong>{quienAbrio(j)}</strong>
              <span className="muted caja-cuando">
                {diaLargo(j.openedAt)}, {hora(j.openedAt)}
              </span>
            </p>
          ) : (
            <p className="muted">Abre la jornada para empezar a recibir pedidos.</p>
          )}
        </div>
        {j && (
          <div className="encabezado-acciones">
            <Link to="/pedidos" className="btn btn-borde">
              <Icono n="bolsa" size={18} /> Ver pedidos
            </Link>
          </div>
        )}
      </div>

      {!j ? (
        <form className="abrir-jornada" onSubmit={abrir}>
          <span className="abrir-ico">
            <Icono n="llave" size={30} />
          </span>
          <h2>Abrir jornada</h2>
          <p className="muted">
            Cuenta el dinero con el que empiezas y confirma con tu contraseña. Desde ese momento
            entran pedidos.
          </p>

          <div className="dia-fijo" aria-label="Día de la jornada">
            <span className="dia-fijo-ico">
              <Icono n="calendario" size={20} />
            </span>
            <span>
              <small>Jornada de hoy</small>
              <strong>{diaLargo(ahora)}</strong>
            </span>
            <span className="dia-fijo-hora">
              <Icono n="reloj" size={15} /> {hora(ahora.getTime())}
            </span>
          </div>

          <Campo label="Dinero inicial en caja">
            <CampoDinero valor={caja} cambiar={setCaja} />
          </Campo>
          <Campo label="Nota (opcional)">
            <input
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={150}
              placeholder="Escribir…"
            />
          </Campo>

          <Campo
            label={`Contraseña de ${sesion?.user?.name ?? ROL[sesion?.role ?? ''] ?? 'tu cuenta'}`}
            ayuda="Queda registrado quién abrió la caja."
          >
            <Clave valor={clave} cambiar={setClave} nueva={false} />
          </Campo>

          <button className="btn btn-primario btn-grande btn-ancho" disabled={ocupado}>
            <Icono n="check" size={18} />{' '}
            {ocupado ? 'Abriendo…' : `Abrir caja · ${dinero(Number(caja) || 0)}`}
          </button>
        </form>
      ) : (
        <>
          {j.note && (
            <p className="muted" style={{ marginTop: -8, marginBottom: 14 }}>
              <Icono n="calendario" size={16} /> {j.note}
            </p>
          )}
          {j.active > 0 && (
            <Aviso tipo="info">
              <Icono n="info" size={18} /> Hay {j.active} pedidos sin terminar. Entrégalos o
              cancélalos antes de cerrar.
            </Aviso>
          )}
          <ResumenJornada j={j} />

          <section className={`zona-cierre ${verCierre ? 'abierta' : ''}`}>
            <button
              type="button"
              className="zona-cierre-titulo"
              aria-expanded={verCierre}
              onClick={(e) => {
                const abrirla = !verCierre;
                setVerCierre(abrirla);
                const zona = e.currentTarget.parentElement;

                if (abrirla && zona)
                  requestAnimationFrame(() =>
                    zona.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
                  );
              }}
            >
              <span className="hoja-ico tono-ico-peligro">
                <Icono n="alerta" size={18} />
              </span>
              <span>
                <strong>Cierre de caja</strong>
                <small>Solo al terminar el turno. Pide tu contraseña.</small>
              </span>
              <Icono n="abajo" size={18} />
            </button>
            {verCierre && (
              <div className="zona-cierre-cuerpo">
                <p className="muted">
                  Al cerrar, los clientes ya no podrán pedir y verás el resumen final de ventas.
                  Esta acción no se puede deshacer.
                </p>
                <button className="btn btn-peligro" onClick={cerrar} disabled={ocupado}>
                  <Icono n="llave" size={18} /> Cerrar jornada
                </button>
              </div>
            )}
          </section>
        </>
      )}

      {cerrada && (
        <Hoja
          titulo="Cierre de caja"
          icono="check"
          tono="ok"
          ancha
          cerrar={() => setCerrada(null)}
          sub={`${fecha(cerrada.openedAt)} – ${cerrada.closedAt ? hora(cerrada.closedAt) : 'ahora'} · Abrió ${quienAbrio(cerrada)}${cerrada.closedByName ? ` · Cerró ${cerrada.closedByName}` : ''}`}
          pie={
            <button className="btn btn-primario" onClick={() => setCerrada(null)}>
              Listo
            </button>
          }
        >
          <ResumenJornada j={cerrada} />
        </Hoja>
      )}
    </>
  );
}
