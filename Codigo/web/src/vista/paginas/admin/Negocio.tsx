import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { admin } from '../../../modelo/api/endpoints';
import type { DiaHorario, MetodoPago, NegocioAdmin } from '../../../modelo/api/types';
import IconoMaterial, { type NombreMaterial } from '../../componentes/comunes/IconoMaterial';
import SeleccionarEnMapa from '../../componentes/comunes/SeleccionarEnMapa';
import {
  Aviso,
  Campo,
  CampoDinero,
  Cargando,
  Encabezado,
  Interruptor,
} from '../../componentes/comunes/ui';
import { dinero, hora12, METODOS, PAGO } from '../../../modelo/reglas/format';
import { useAccion, useDatos } from '../../../controlador/hooks/hooks';
import { useNegocio } from '../../../controlador/estado/negocio';

type Bloque = 'local' | 'horario' | 'tipos' | 'domicilios' | 'impuestos' | 'pagos';

// La semana se muestra de lunes a domingo; en los datos 0 es domingo.
const SEMANA: { i: number; nombre: string }[] = [
  { i: 1, nombre: 'Lunes' },
  { i: 2, nombre: 'Martes' },
  { i: 3, nombre: 'Miércoles' },
  { i: 4, nombre: 'Jueves' },
  { i: 5, nombre: 'Viernes' },
  { i: 6, nombre: 'Sábado' },
  { i: 0, nombre: 'Domingo' },
];

const BLOQUES: {
  k: Bloque;
  titulo: string;
  icono: NombreMaterial;
  resumen: (c: NegocioAdmin) => string;
}[] = [
  {
    k: 'local',
    titulo: 'Datos del local',
    icono: 'tienda',
    resumen: (c) =>
      [c.info.name, c.info.city].filter(Boolean).join(' · ') || 'Nombre, ciudad, WhatsApp',
  },
  {
    k: 'horario',
    titulo: 'Horario',
    icono: 'horario',
    resumen: (c) => {
      if (!c.schedule.usar) return 'Sin horario: abre con la jornada';
      const hoy = c.schedule.dias[new Date().getDay()];
      return hoy.activo ? `Hoy de ${hora12(hoy.abre)} a ${hora12(hoy.cierra)}` : 'Hoy cerrado';
    },
  },
  {
    k: 'tipos',
    titulo: 'Tipos de pedido',
    icono: 'servicio',
    resumen: (c) =>
      ['Mesa', c.orderTypes.recoger && 'para llevar', c.orderTypes.domicilio && 'domicilio']
        .filter(Boolean)
        .join(', '),
  },
  {
    k: 'domicilios',
    titulo: 'Domicilios',
    icono: 'moto',
    resumen: (c) =>
      `${c.delivery.fee ? dinero(c.delivery.fee) : 'Sin valor fijo'}${c.delivery.minimum ? ` · mínimo ${dinero(c.delivery.minimum)}` : ''}`,
  },
  {
    k: 'impuestos',
    titulo: 'Impuestos',
    icono: 'recibo',
    resumen: (c) =>
      c.taxes.incEnabled ? `Impuesto al consumo ${c.taxes.incRate} %` : 'Sin impuesto al consumo',
  },
  {
    k: 'pagos',
    titulo: 'Medios de pago',
    icono: 'pagos',
    resumen: (c) =>
      `${c.paymentMethods.length} ${c.paymentMethods.length === 1 ? 'activo' : 'activos'}`,
  },
];

// Pantallas del administrador que viven dentro de Configuración (ya no están en el menú lateral).
const APARTADOS: { a: string; titulo: string; desc: string; icono: NombreMaterial }[] = [
  { a: '/admin/productos', titulo: 'Productos', desc: 'Menú, precios y fotos', icono: 'productos' },
  {
    a: '/admin/mesas',
    titulo: 'Configurar mesas',
    desc: 'Zonas, capacidad y meseros',
    icono: 'mesas',
  },
  { a: '/admin/personal', titulo: 'Personal', desc: 'Cuentas del equipo', icono: 'personal' },
  {
    a: '/admin/historial',
    titulo: 'Historial',
    desc: 'Jornadas, pedidos y cierres',
    icono: 'historial',
  },
];

// Configuración del restaurante, por bloques como en los programas de caja conocidos:
// en PC, la lista de bloques a la izquierda y el bloque elegido a la derecha;
// en el celular, primero la lista y al tocar un bloque se abre su pantalla.
export default function Negocio() {
  const { datos, error, cargando } = useDatos(admin.negocio);
  const [conf, setConf] = useState<NegocioAdmin | null>(null);

  useEffect(() => {
    if (datos) setConf(datos);
  }, [datos]);

  const [params] = useSearchParams();
  const elegido = BLOQUES.find((b) => b.k === params.get('b'))?.k ?? null;
  const visible: Bloque = elegido ?? 'local';

  if (error) return <Aviso>{error}</Aviso>;
  if (cargando || !conf) return <Cargando />;

  return (
    <>
      <Encabezado
        titulo="Configuración"
        sub="Cómo funciona tu restaurante en la web, la caja y los domicilios."
      />
      <div className={`conf ${elegido ? 'conf-con-bloque' : ''}`}>
        <nav className="conf-menu" aria-label="Partes de la configuración">
          <span className="conf-grupo">Tu negocio</span>
          {BLOQUES.map((b) => (
            <Link
              key={b.k}
              to={`?b=${b.k}`}
              replace={!!elegido}
              className={`conf-item ${visible === b.k ? 'act' : ''}`}
              aria-current={visible === b.k ? 'page' : undefined}
            >
              <span className="conf-ico">
                <IconoMaterial n={b.icono} size={22} />
              </span>
              <span className="conf-item-txt">
                <b>{b.titulo}</b>
                <small>{b.resumen(conf)}</small>
              </span>
              <IconoMaterial n="seguir" size={22} className="conf-flecha" />
            </Link>
          ))}
          {/* Apartados con pantalla propia: se abren completos y vuelven con «Volver a Configuración». */}
          <span className="conf-grupo">Administración</span>
          {APARTADOS.map((x) => (
            <Link key={x.a} to={x.a} className="conf-item conf-apartado">
              <span className="conf-ico">
                <IconoMaterial n={x.icono} size={22} />
              </span>
              <span className="conf-item-txt">
                <b>{x.titulo}</b>
                <small>{x.desc}</small>
              </span>
              <IconoMaterial n="seguir" size={22} className="conf-flecha" />
            </Link>
          ))}
        </nav>
        <div className="conf-panel-zona">
          <Link to="/admin/negocio" className="btn btn-texto volver conf-volver">
            <IconoMaterial n="atras" size={20} /> Configuración
          </Link>
          <BloqueVista key={visible} bloque={visible} conf={conf} guardado={setConf} />
        </div>
      </div>
    </>
  );
}

/** Cada bloque se edita y se guarda por su cuenta. */
function BloqueVista({
  bloque,
  conf,
  guardado,
}: {
  bloque: Bloque;
  conf: NegocioAdmin;
  guardado: (c: NegocioAdmin) => void;
}) {
  const { recargar } = useNegocio();
  const { ocupado, ejecutar } = useAccion();
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; t: string } | null>(null);
  const b = BLOQUES.find((x) => x.k === bloque)!;

  const guardar = (parcial: Partial<NegocioAdmin>) => {
    setMsg(null);

    ejecutar(
      async () => {
        const r = await admin.guardarNegocio(parcial);
        guardado(r);
        recargar();
        setMsg({ tipo: 'ok', t: 'Cambios guardados.' });
      },
      (t) => setMsg({ tipo: 'error', t }),
    );
  };

  const props = { conf, guardar, ocupado, msg };

  return (
    <section className="conf-panel" aria-labelledby="conf-titulo">
      <div className="conf-panel-cab">
        <span className="conf-ico grande">
          <IconoMaterial n={b.icono} size={26} />
        </span>
        <h2 id="conf-titulo">{b.titulo}</h2>
      </div>
      {bloque === 'local' && <Local {...props} />}
      {bloque === 'horario' && <Horario {...props} />}
      {bloque === 'tipos' && <Tipos {...props} />}
      {bloque === 'domicilios' && <Domicilios {...props} />}
      {bloque === 'impuestos' && <Impuestos {...props} />}
      {bloque === 'pagos' && <Pagos {...props} />}
    </section>
  );
}

interface PropsBloque {
  conf: NegocioAdmin;
  guardar: (p: Partial<NegocioAdmin>) => void;
  ocupado: boolean;
  msg: { tipo: 'ok' | 'error'; t: string } | null;
}

function Pie({
  ocupado,
  msg,
  children,
}: {
  ocupado: boolean;
  msg: PropsBloque['msg'];
  children?: ReactNode;
}) {
  return (
    <>
      {msg && <Aviso tipo={msg.tipo}>{msg.t}</Aviso>}
      <div className="conf-pie">
        {children}
        <button className="btn btn-primario" disabled={ocupado}>
          Guardar cambios
        </button>
      </div>
    </>
  );
}

function Local({ conf, guardar, ocupado, msg }: PropsBloque) {
  const [f, setF] = useState({ ...conf.info, whatsapp: conf.info.whatsapp.replace(/^57/, '') });

  const campo = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        guardar({ info: f });
      }}
    >
      <p className="muted conf-desc">Lo que ven tus clientes en la web y en sus pedidos.</p>
      <div className="conf-fila">
        <Campo label="Nombre del restaurante">
          <input value={f.name} onChange={campo('name')} required minLength={2} maxLength={60} />
        </Campo>
        <Campo label="Ciudad" ayuda="El mapa de domicilios busca las direcciones en esta ciudad.">
          <input value={f.city} onChange={campo('city')} maxLength={60} placeholder="Pasto" />
        </Campo>
      </div>
      <div className="conf-fila">
        <div className="campo">
          <Campo
            label="Dirección del local"
            ayuda="Los clientes la ven y con el mapa les abre Google Maps para llegar."
          >
            <input
              value={f.address}
              onChange={campo('address')}
              maxLength={120}
              placeholder="Cra 24 # 18-35, Centro"
            />
          </Campo>
          <SeleccionarEnMapa
            punto={f.location}
            ciudad={f.city}
            titulo="¿Dónde queda el local?"
            boton="El local queda aquí"
            cambiar={(p) => setF((x) => ({ ...x, location: p }))}
            alElegir={(l) => {
              if (l?.direccion && f.address.trim().length < 5)
                setF((x) => ({
                  ...x,
                  address: [l.direccion, l.barrio].filter(Boolean).join(', '),
                }));
            }}
          />
        </div>
        <Campo label="WhatsApp" ayuda="Los clientes verán el botón «Escríbenos por WhatsApp».">
          <input
            value={f.whatsapp}
            onChange={campo('whatsapp')}
            inputMode="tel"
            maxLength={20}
            placeholder="312 345 6789"
          />
        </Campo>
      </div>
      <Pie ocupado={ocupado} msg={msg} />
    </form>
  );
}

function Horario({ conf, guardar, ocupado, msg }: PropsBloque) {
  const [usar, setUsar] = useState(conf.schedule.usar);
  const [dias, setDias] = useState<DiaHorario[]>(conf.schedule.dias);

  const cambiar = (i: number, d: Partial<DiaHorario>) =>
    setDias((ds) => ds.map((x, j) => (j === i ? { ...x, ...d } : x)));

  const hoy = dias[new Date().getDay()];

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        guardar({ schedule: { usar, dias } });
      }}
    >
      <p className="muted conf-desc">
        A la hora de cierre, la tienda en línea deja de recibir pedidos sola. En el local se sigue
        trabajando con la jornada.
      </p>
      <Interruptor on={usar} cambiar={setUsar} label="Usar este horario para la tienda en línea" />
      <div className={`conf-dias ${usar ? '' : 'apagado'}`} inert={!usar}>
        {SEMANA.map(({ i, nombre }) => {
          const d = dias[i];

          return (
            <div key={i} className={`conf-dia ${d.activo ? '' : 'cerrado'}`}>
              <b>{nombre}</b>
              <Interruptor
                on={d.activo}
                cambiar={(v) => cambiar(i, { activo: v })}
                label={d.activo ? 'Abierto' : 'Cerrado'}
              />
              <label className="conf-hora">
                <span>Abre</span>
                <input
                  type="time"
                  value={d.abre}
                  disabled={!d.activo}
                  onChange={(e) => cambiar(i, { abre: e.target.value })}
                  required
                />
              </label>
              <label className="conf-hora">
                <span>Cierra</span>
                <input
                  type="time"
                  value={d.cierra}
                  disabled={!d.activo}
                  onChange={(e) => cambiar(i, { cierra: e.target.value })}
                  required
                />
              </label>
            </div>
          );
        })}
      </div>
      {usar && (
        <p className="conf-nota">
          <IconoMaterial n="horario" size={18} />
          <span>
            {hoy.activo
              ? `Hoy la tienda en línea recibe pedidos de ${hora12(hoy.abre)} a ${hora12(hoy.cierra)}`
              : 'Hoy la tienda en línea no recibe pedidos.'}{' '}
            Si cierras después de medianoche, pon la hora de la madrugada (por ejemplo, 2:00 a. m.).
          </span>
        </p>
      )}
      <Pie ocupado={ocupado} msg={msg} />
    </form>
  );
}

function Tipos({ conf, guardar, ocupado, msg }: PropsBloque) {
  const [t, setT] = useState(conf.orderTypes);

  const tarjeta = (
    titulo: string,
    icono: NombreMaterial,
    texto: string,
    on: boolean,
    cambiar?: (v: boolean) => void,
  ) => (
    <div className={`conf-tipo ${on ? 'on' : ''}`}>
      <span className="conf-ico">
        <IconoMaterial n={icono} size={22} />
      </span>
      <span className="conf-tipo-txt">
        <b>{titulo}</b>
        <small>{texto}</small>
      </span>
      {cambiar ? (
        <Interruptor on={on} cambiar={cambiar} label={on ? 'Activo' : 'Apagado'} />
      ) : (
        <span className="conf-siempre">Siempre</span>
      )}
    </div>
  );

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        guardar({ orderTypes: t });
      }}
    >
      <p className="muted conf-desc">
        Lo que pueden pedir tus clientes desde la web. En el local siempre puedes tomar los tres.
      </p>
      <div className="conf-tipos">
        {tarjeta('Mesa', 'servicio', 'Pedidos en el local con mesero o caja.', true)}
        {tarjeta(
          'Para llevar',
          'tienda',
          t.recoger
            ? 'El cliente pide en la web y recoge en el local.'
            : 'Apagado: la web no deja pedir para llevar.',
          t.recoger,
          (v) => setT({ ...t, recoger: v }),
        )}
        {tarjeta(
          'Domicilio',
          'moto',
          t.domicilio
            ? 'El cliente pide en la web y se lo llevan a la casa.'
            : 'Apagado: la web dirá «Hoy no hay domicilios».',
          t.domicilio,
          (v) => setT({ ...t, domicilio: v }),
        )}
      </div>
      <Pie ocupado={ocupado} msg={msg} />
    </form>
  );
}

const MINUTOS = [20, 30, 45, 60];

function Domicilios({ conf, guardar, ocupado, msg }: PropsBloque) {
  const [valor, setValor] = useState(conf.delivery.fee ? String(conf.delivery.fee) : '');
  const [minimo, setMinimo] = useState(conf.delivery.minimum ? String(conf.delivery.minimum) : '');
  const [minutos, setMinutos] = useState(conf.delivery.minutes);

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();

        guardar({
          delivery: { fee: Number(valor || 0), minimum: Number(minimo || 0), minutes: minutos },
        });
      }}
    >
      <p className="muted conf-desc">El valor del domicilio no suma a las ventas del local.</p>
      <div className="conf-fila">
        <Campo
          label="Valor del domicilio sugerido"
          ayuda="Sale escrito al despachar; caja lo puede cambiar."
        >
          <CampoDinero valor={valor} cambiar={setValor} />
        </Campo>
        <Campo
          label="Pedido mínimo en la web"
          ayuda="Con menos de eso, la web no deja pedir domicilio. 0 = sin mínimo."
        >
          <CampoDinero valor={minimo} cambiar={setMinimo} />
        </Campo>
      </div>
      <div className="campo">
        <span className="campo-label">Tiempo de entrega aproximado</span>
        <div className="chips" style={{ marginBottom: 0 }}>
          {MINUTOS.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={minutos === m}
              className={minutos === m ? 'sel' : ''}
              onClick={() => setMinutos(m)}
            >
              {m} min
            </button>
          ))}
        </div>
        <span className="campo-ayuda">Se le muestra al cliente cuando pide domicilio.</span>
      </div>
      <Pie ocupado={ocupado} msg={msg} />
    </form>
  );
}

function Impuestos({ conf, guardar, ocupado, msg }: PropsBloque) {
  const [on, setOn] = useState(conf.taxes.incEnabled);
  const [tarifa, setTarifa] = useState(String(conf.taxes.incRate));

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        guardar({ taxes: { incEnabled: on, incRate: Number(tarifa || 0) } });
      }}
    >
      <p className="muted conf-desc">
        El impuesto al consumo (INC) se suma al total de la cuenta de la mesa.
      </p>
      <Interruptor on={on} cambiar={setOn} label="Cobrar impuesto al consumo (INC)" />
      {on && (
        <Campo label="Tarifa (%)" ayuda="En Colombia suele ser 8 %.">
          <input
            type="number"
            min={0}
            max={30}
            step="0.5"
            value={tarifa}
            onChange={(e) => setTarifa(e.target.value)}
            style={{ maxWidth: 160 }}
          />
        </Campo>
      )}
      <Pie ocupado={ocupado} msg={msg} />
    </form>
  );
}

function Pagos({ conf, guardar, ocupado, msg }: PropsBloque) {
  const [m, setM] = useState<MetodoPago[]>(conf.paymentMethods);

  const alternar = (x: MetodoPago) =>
    setM((l) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]));

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        guardar({ paymentMethods: METODOS.filter((x) => m.includes(x)) });
      }}
    >
      <p className="muted conf-desc">
        Los que salen al cobrar en caja. Toca para activar o apagar.
      </p>
      <div className="conf-pagos">
        {METODOS.map((x) => (
          <button
            type="button"
            key={x}
            aria-pressed={m.includes(x)}
            className={`conf-pago ${m.includes(x) ? 'on' : ''}`}
            onClick={() => alternar(x)}
          >
            <span>{PAGO[x]}</span>
            <span className="conf-pago-marca" aria-hidden>
              {m.includes(x) ? '✓' : ''}
            </span>
          </button>
        ))}
      </div>
      {!m.length && <Aviso>Deja activo al menos un medio de pago.</Aviso>}
      <Pie ocupado={ocupado || !m.length} msg={msg} />
    </form>
  );
}
