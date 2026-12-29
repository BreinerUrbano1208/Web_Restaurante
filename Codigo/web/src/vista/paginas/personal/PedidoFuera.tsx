import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { pedidos, publico, salon } from '../../../modelo/api/endpoints';
import type { MetodoPago, Pedido, Personalizacion, Producto } from '../../../modelo/api/types';
import Adiciones, { FlechaAdiciones } from '../../componentes/pedidos/Adiciones';
import { avisar } from '../../componentes/comunes/Avisos';
import CajaProductos from '../../componentes/pedidos/CajaProductos';
import Frases from '../../componentes/pedidos/Frases';
import Icono from '../../componentes/comunes/Icono';
import { Aviso, Campo, Contador, Hoja, Vacio } from '../../componentes/comunes/ui';
import { dinero, numPedido } from '../../../modelo/reglas/format';
import { useAccion, useDatos } from '../../../controlador/hooks/hooks';
import {
  adicionesDe,
  claveDe,
  extraDe,
  MAX_NOTA,
  repartirAdiciones,
  vacia,
} from '../../../modelo/reglas/personalizar';
import { esAdicion } from '../../../modelo/reglas/tienda';

interface Linea {
  p: Producto;
  n: number;
  extra: Personalizacion | null;
}

// Tomar o editar un pedido para llevar o domicilio en pantalla completa, como la cuenta de una mesa:
// en PC, los productos a la izquierda y el pedido con los datos del cliente a la derecha;
// en el celular, el pedido debajo y los productos se agregan en una ventana.
export default function PedidoFuera() {
  const { tipo, id } = useParams();
  const editandoId = id ? Number(id) : null;
  if (tipo !== 'recoger' && tipo !== 'domicilio') return <Navigate to="/salon" replace />;
  if (id && !Number.isInteger(editandoId)) return <Navigate to={`/fuera/${tipo}`} replace />;

  return editandoId ? (
    <CargarPedido tipo={tipo} id={editandoId} />
  ) : (
    <Formulario key="nuevo" tipo={tipo} />
  );
}

/** Al editar, primero trae el pedido; si ya no se puede editar, lo dice. */
function CargarPedido({ tipo, id }: { tipo: 'recoger' | 'domicilio'; id: number }) {
  const { datos, error } = useDatos(() => pedidos.activos(), 0, [id]);

  const volver = (
    <Link to={`/fuera/${tipo}`} className="btn btn-texto volver">
      <Icono n="atras" size={18} /> {tipo === 'domicilio' ? 'Domicilios' : 'Para llevar'}
    </Link>
  );

  if (error && !datos)
    return (
      <>
        {volver}
        <Aviso>No pudimos cargar el pedido. {error}</Aviso>
      </>
    );

  if (!datos)
    return (
      <>
        {volver}
        <div className="esqueleto" style={{ height: 320 }} />
      </>
    );

  const p = datos.find((x) => x.id === id && x.type === tipo);

  if (!p || !['RECIBIDO', 'EN_PREPARACION'].includes(p.status) || p.paid) {
    return (
      <>
        {volver}
        <Vacio icono="info">
          <strong>Este pedido ya no se puede editar</strong>Solo se editan los pedidos que siguen en
          cocina y no se han cobrado.
        </Vacio>
      </>
    );
  }

  return <Formulario key={p.id} tipo={tipo} editar={p} />;
}

function Formulario({ tipo, editar }: { tipo: 'recoger' | 'domicilio'; editar?: Pedido }) {
  const navegar = useNavigate();
  const dom = tipo === 'domicilio';
  const seccion = `/fuera/${tipo}`;
  const { datos: productos } = useDatos(publico.productos);
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [notaAbierta, setNotaAbierta] = useState<number | null>(null);
  // Producto por enviar al que se le están poniendo adiciones.
  const [adicionar, setAdicionar] = useState<number | null>(null);
  const [nota, setNota] = useState(editar?.note ?? '');
  const [nombre, setNombre] = useState(editar?.customerName ?? '');
  const [celular, setCelular] = useState(editar?.phone ?? '');
  const [direccion, setDireccion] = useState(editar?.address ?? '');
  const [barrio, setBarrio] = useState(editar?.neighborhood ?? '');
  const [elegir, setElegir] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();
  // La forma de pago se elige al cobrar. Al editar se conserva la que tenía.
  const pago: MetodoPago = editar?.paymentMethod ?? 'EFECTIVO';

  // Al editar, los productos del pedido se cargan en cuanto llega el menú. Los que ya no están disponibles se avisan.
  const [cargado, setCargado] = useState(!editar);
  const [faltantes, setFaltantes] = useState<string[]>([]);

  useEffect(() => {
    if (cargado || !editar || !productos) return;
    const ls: Linea[] = [];
    const sin: string[] = [];

    for (const it of editar.items) {
      const p = productos.find((x) => x.id === it.productId);

      if (p) ls.push({ p, n: it.quantity, extra: it.custom ?? null });
      else sin.push(it.name);
    }

    setLineas(ls);
    setFaltantes(sin);
    setCargado(true);
  }, [cargado, editar, productos]);

  const sumar = (p: Producto, extra: Personalizacion | null) =>
    setLineas((ls) => {
      const k = claveDe(p.id, extra);
      const i = ls.findIndex((l) => claveDe(l.p.id, l.extra) === k);

      return i < 0
        ? [...ls, { p, n: 1, extra }]
        : ls.map((l, j) => (j === i ? { ...l, n: Math.min(99, l.n + 1) } : l));
    });

  const fijar = (i: number, n: number) => {
    if (n <= 0) setNotaAbierta(null);

    setLineas((ls) =>
      n <= 0 ? ls.filter((_, j) => j !== i) : ls.map((l, j) => (j === i ? { ...l, n } : l)),
    );
  };

  const notaDe = (i: number, texto: string) =>
    setLineas((ls) =>
      ls.map((l, j) => {
        if (j !== i) return l;

        const extra: Personalizacion = {
          remove: l.extra?.remove ?? [],
          choices: l.extra?.choices ?? [],
          ...(texto ? { note: texto } : {}),
        };
        return { ...l, extra: vacia(extra) ? null : extra };
      }),
    );

  const cuantos = (pid: number) =>
    lineas.filter((l) => l.p.id === pid).reduce((s, l) => s + l.n, 0);

  const unidades = lineas.reduce((s, l) => s + l.n, 0);
  const total = lineas.reduce((s, l) => s + (l.p.price + extraDe(l.extra)) * l.n, 0);

  const items = lineas.map((l) => ({
    productId: l.p.id,
    quantity: l.n,
    ...(l.extra
      ? {
          remove: l.extra.remove,
          choices: l.extra.choices.map((c) => ({ group: c.group, option: c.option })),
          ...(l.extra.note?.trim() ? { note: l.extra.note.trim() } : {}),
        }
      : {}),
  }));

  // Lo que falta por llenar (los mismos límites que revisa el servidor).
  const falta = (() => {
    if (nombre.trim().length < 2) return 'Escribe el nombre del cliente.';
    const digitos = celular.replace(/\D/g, '').replace(/^57(?=3\d{9}$)/, '');

    if ((dom || digitos) && !/^3\d{9}$/.test(digitos))
      return 'Escribe un celular válido: 10 números, empieza por 3.';

    if (dom && direccion.trim().length < 5) return 'Escribe la dirección de entrega.';
    if (dom && barrio.trim().length < 2) return 'Escribe el barrio o conjunto.';
    return null;
  })();

  const enviar = () => {
    if (falta) {
      setError(falta);
      return;
    }

    setError(null);

    ejecutar(async () => {
      const datos = {
        customerName: nombre.trim(),
        phone: celular.trim(),
        paymentMethod: pago,
        note: nota.trim(),
        items,
        ...(dom ? { address: direccion.trim(), neighborhood: barrio.trim() } : {}),
      };

      if (editar) {
        const p = await salon.editarFuera(editar.id, datos);
        avisar(`Pedido ${numPedido(p.id)} actualizado. Cocina ya ve el cambio`);
      } else {
        const p = await salon.pedirFuera({ type: tipo, ...datos });
        avisar(`Pedido ${numPedido(p.id)} de ${p.customerName} enviado a cocina`);
      }

      navegar(seccion);
    }, setError);
  };

  const titulo = editar
    ? `Editar pedido ${numPedido(editar.id)}`
    : dom
      ? 'Nuevo domicilio'
      : 'Nuevo pedido para llevar';

  return (
    <>
      <Link to={seccion} className="btn btn-texto volver">
        <Icono n="atras" size={18} /> {dom ? 'Domicilios' : 'Para llevar'}
      </Link>
      <div className="caja-cabeza">
        <div className="fuera-pantalla-cabeza" style={{ margin: 0 }}>
          <span className={`fuera-ico fuera-ico-${tipo}`}>
            <Icono n={dom ? 'moto' : 'bolsa'} size={24} />
          </span>
          <h1>{titulo}</h1>
        </div>
        {/* En el celular los productos se eligen en una ventana. */}
        <button
          className="btn btn-suave btn-grande solo-caja-movil"
          onClick={() => setElegir(true)}
        >
          <Icono n="mas" size={18} /> Agregar productos
        </button>
      </div>

      <div className="caja-pos">
        <CajaProductos agregar={sumar} cuantos={cuantos} />

        <aside className="caja-cuenta" aria-label={titulo}>
          <section className="fuera-cliente">
            <h2 className="caja-sub">{dom ? 'Cliente y entrega' : 'Cliente'}</h2>
            <div className="fuera-campos">
              <Campo label="Nombre del cliente">
                <input
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  maxLength={60}
                  autoComplete="off"
                  autoFocus={!editar}
                />
              </Campo>
              <Campo label={dom ? 'Celular' : 'Celular (opcional)'}>
                <input
                  value={celular}
                  onChange={(e) => setCelular(e.target.value)}
                  maxLength={20}
                  inputMode="tel"
                  placeholder="300 123 4567"
                  autoComplete="off"
                />
              </Campo>
              {dom && (
                <>
                  <Campo label="Dirección">
                    <input
                      value={direccion}
                      onChange={(e) => setDireccion(e.target.value)}
                      maxLength={120}
                      placeholder="Cra 10 # 20-30, apto 401"
                      autoComplete="off"
                    />
                  </Campo>
                  <Campo label="Barrio o conjunto">
                    <input
                      value={barrio}
                      onChange={(e) => setBarrio(e.target.value)}
                      maxLength={60}
                      autoComplete="off"
                    />
                  </Campo>
                </>
              )}
            </div>
          </section>

          <section className="caja-envio">
            <h2 className="caja-sub">
              Lo que lleva{' '}
              <span className="muted">
                {unidades ? `${unidades} ${unidades === 1 ? 'producto' : 'productos'}` : ''}
              </span>
            </h2>
            {faltantes.length > 0 && (
              <p className="falta-dato" role="alert">
                <Icono n="alerta" size={16} /> Ya no está disponible: {faltantes.join(', ')}. Al
                guardar, sale del pedido.
              </p>
            )}
            {!cargado ? (
              <div className="esqueleto" style={{ height: 80 }} />
            ) : lineas.length === 0 ? (
              <Vacio icono={dom ? 'moto' : 'bolsa'}>
                <strong>Todavía no lleva nada</strong>
                <span className="muted chico">Toca los productos para armar el pedido.</span>
              </Vacio>
            ) : (
              lineas.map((l, i) => {
                const abierta = notaAbierta === i;
                const conNota = l.extra?.note?.trim();

                return (
                  <div key={i} className="caja-linea fuera-linea">
                    <Contador valor={l.n} cambiar={(v) => fijar(i, v)} />
                    <div className="caja-linea-info">
                      <strong>{l.p.title}</strong>
                      <Frases c={l.extra ? { ...l.extra, note: undefined } : null} />
                      {!abierta && conNota && (
                        <span className="lleva-nota-txt">Nota: {conNota}</span>
                      )}
                    </div>
                    {!esAdicion(l.p) && (
                      <FlechaAdiciones
                        nombre={l.p.title}
                        tiene={adicionesDe(l.extra).length > 0}
                        abrir={() => setAdicionar(i)}
                      />
                    )}
                    <button
                      type="button"
                      className={`lleva-nota-btn ${conNota ? 'tiene' : ''}`}
                      aria-expanded={abierta}
                      aria-label={`Nota para ${l.p.title}`}
                      title="Nota para este producto"
                      onClick={() => setNotaAbierta(abierta ? null : i)}
                    >
                      <Icono n="nota" size={18} />
                    </button>
                    <b className="caja-precio">{dinero((l.p.price + extraDe(l.extra)) * l.n)}</b>
                    {abierta && (
                      <input
                        className="lleva-nota"
                        autoFocus
                        value={l.extra?.note ?? ''}
                        maxLength={MAX_NOTA}
                        placeholder={`Nota para ${l.p.title}: sin cebolla, bien asado…`}
                        onChange={(e) => notaDe(i, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            setNotaAbierta(null);
                          }
                        }}
                      />
                    )}
                  </div>
                );
              })
            )}
            <input
              className="caja-nota"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={300}
              placeholder="Indicaciones para la cocina (opcional)"
              aria-label="Indicaciones para la cocina"
            />
          </section>

          <section className="caja-cobro fuera-enviar">
            <div className="linea caja-total">
              <span>Total</span>
              <strong>{dinero(total)}</strong>
            </div>
            {error && (
              <p className="falta-dato" role="alert">
                <Icono n="alerta" size={16} /> {error}
              </p>
            )}
            <div className="caja-envio-acc">
              {lineas.length > 0 && !editar && (
                <button
                  className="btn btn-borde"
                  onClick={() => {
                    setLineas([]);
                    setNotaAbierta(null);
                  }}
                >
                  Quitar todo
                </button>
              )}
              <button
                className="btn btn-primario btn-grande"
                disabled={ocupado || !items.length || !cargado}
                onClick={enviar}
              >
                <Icono n={editar ? 'check' : 'fuego'} size={18} />{' '}
                {editar ? 'Guardar cambios' : 'Enviar a cocina'} · {dinero(total)}
              </button>
            </div>
            <p className="muted chico caja-pie">El pago se elige al cobrar.</p>
          </section>
        </aside>
      </div>

      {adicionar !== null && lineas[adicionar] && (
        <Adiciones
          nombre={lineas[adicionar].p.title}
          unidades={Array.from({ length: lineas[adicionar].n }, () =>
            adicionesDe(lineas[adicionar].extra),
          )}
          cerrar={() => setAdicionar(null)}
          guardar={(us) => {
            setNotaAbierta(null);
            setLineas((ls) => repartirAdiciones(ls, adicionar, us));
          }}
        />
      )}
      {elegir && (
        <Hoja
          titulo="Agregar productos"
          icono={dom ? 'moto' : 'bolsa'}
          ancha
          cerrar={() => setElegir(false)}
          pie={
            <>
              <span className="muted" style={{ marginRight: 'auto', alignSelf: 'center' }}>
                {unidades
                  ? `${unidades} ${unidades === 1 ? 'producto' : 'productos'} · ${dinero(total)}`
                  : 'Toca los productos'}
              </span>
              <button className="btn btn-primario btn-grande" onClick={() => setElegir(false)}>
                <Icono n="check" size={18} /> Listo
              </button>
            </>
          }
        >
          <div className="fuera-hoja-productos">
            <CajaProductos agregar={sumar} cuantos={cuantos} />
          </div>
        </Hoja>
      )}
    </>
  );
}
