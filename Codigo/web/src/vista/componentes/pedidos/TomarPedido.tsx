import { useEffect, useMemo, useState } from 'react';
import { publico, salon } from '../../../modelo/api/endpoints';
import type { MetodoPago, Pedido, Personalizacion, Producto } from '../../../modelo/api/types';
import { categoria, ordenCategorias } from '../../../modelo/reglas/categoria';
import { dinero, numPedido } from '../../../modelo/reglas/format';
import { useAccion, useDatos } from '../../../controlador/hooks/hooks';
import {
  adicionesDe,
  claveDe,
  esPersonalizable,
  exigeEleccion,
  extraDe,
  MAX_NOTA,
  repartirAdiciones,
  vacia,
} from '../../../modelo/reglas/personalizar';
import { esAdicion } from '../../../modelo/reglas/tienda';
import Adiciones, { FlechaAdiciones } from './Adiciones';
import { avisar } from '../comunes/Avisos';
import ElegirOpciones from './ElegirOpciones';
import Frases from './Frases';
import Icono from '../comunes/Icono';
import { Campo, Contador, Hoja, Miniatura } from '../comunes/ui';
import { useDeslizarLado } from '../../../controlador/hooks/deslizarLado';
import { useBorradorMesa } from '../../../controlador/hooks/borradorMesa';

interface Linea {
  p: Producto;
  n: number;
  extra: Personalizacion | null;
}

/** A quién va el pedido: a una mesa, o a un cliente que se lo lleva o lo recibe en casa. */
export type Destino = { tipo: 'mesa'; mesa: number } | { tipo: 'recoger' | 'domicilio' };

// El personal toma un pedido: busca productos, los personaliza y lo manda a cocina.
// Para llevar y domicilio además piden los datos del cliente.
// Con «editar» se abre lleno con un pedido para llevar o domicilio que ya existe y, al guardar, lo reemplaza.
export default function TomarPedido({
  destino,
  editar,
  cerrar,
  listo,
}: {
  destino: Destino;
  editar?: Pedido;
  cerrar: () => void;
  listo: () => void;
}) {
  const deslizarCats = useDeslizarLado<HTMLDivElement>();
  const { datos: productos } = useDatos(publico.productos);

  // En una mesa, lo que se va armando queda guardado aunque se cierre la ventana o se cambie de apartado.
  const [lineas, setLineas] = useBorradorMesa<Linea>(
    destino.tipo === 'mesa' && !editar ? destino.mesa : null,
  );
  const [eligiendo, setEligiendo] = useState<Producto | null>(null);
  const [nota, setNota] = useState(editar?.note ?? '');
  // Nota de un solo producto: se despliega debajo de su línea para no ocupar espacio.
  const [notaAbierta, setNotaAbierta] = useState<number | null>(null);
  const [buscar, setBuscar] = useState('');
  const [cat, setCat] = useState('Todo');
  const [error, setError] = useState<string | null>(null);
  const fuera = destino.tipo !== 'mesa';
  const domicilio = destino.tipo === 'domicilio';
  const [nombre, setNombre] = useState(editar?.customerName ?? '');
  const [celular, setCelular] = useState(editar?.phone ?? '');
  // Producto por enviar al que se le están poniendo adiciones.
  const [adicionar, setAdicionar] = useState<number | null>(null);
  const [direccion, setDireccion] = useState(editar?.address ?? '');
  const [barrio, setBarrio] = useState(editar?.neighborhood ?? '');
  // La forma de pago no se pregunta aquí: se elige al cobrar (o en «Cobrar antes de servir»). Al editar se conserva la que tenía.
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

  const { ocupado, ejecutar } = useAccion();

  const cats = useMemo(
    () => ['Todo', ...[...new Set((productos ?? []).map((p) => p.category))].sort(ordenCategorias)],
    [productos],
  );

  const visibles = useMemo(
    () =>
      (productos ?? [])
        .filter(
          (p) =>
            (cat === 'Todo' || p.category === cat) &&
            p.title.toLowerCase().includes(buscar.toLowerCase()),
        )
        .sort((a, b) => ordenCategorias(a.category, b.category)),
    [productos, buscar, cat],
  );
  const clave = (l: { p: Producto; extra: Personalizacion | null }) => claveDe(l.p.id, l.extra);

  const sumar = (p: Producto, n: number, extra: Personalizacion | null = null) =>
    setLineas((ls) => {
      const k = claveDe(p.id, extra);
      const i = ls.findIndex((l) => clave(l) === k);
      if (i < 0) return n > 0 ? [...ls, { p, n, extra }] : ls;
      const m = Math.min(99, ls[i].n + n);

      return m <= 0
        ? ls.filter((_, j) => j !== i)
        : ls.map((l, j) => (j === i ? { ...l, n: m } : l));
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

  const deProducto = (id: number) =>
    lineas.filter((l) => l.p.id === id).reduce((s, l) => s + l.n, 0);

  const simple = (p: Producto) =>
    !exigeEleccion(p) && lineas.every((l) => l.p.id !== p.id || !l.extra);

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
  const unidades = lineas.reduce((s, l) => s + l.n, 0);
  const total = lineas.reduce((s, l) => s + (l.p.price + extraDe(l.extra)) * l.n, 0);

  // Lo que falta por llenar (los mismos límites que revisa el servidor).
  const falta = (() => {
    if (!fuera) return null;
    if (nombre.trim().length < 2) return 'Escribe el nombre del cliente.';
    const digitos = celular.replace(/\D/g, '').replace(/^57(?=3\d{9}$)/, '');

    if ((domicilio || digitos) && !/^3\d{9}$/.test(digitos))
      return 'Escribe un celular válido: 10 números, empieza por 3.';

    if (domicilio && direccion.trim().length < 5) return 'Escribe la dirección de entrega.';
    if (domicilio && barrio.trim().length < 2) return 'Escribe el barrio o conjunto.';
    return null;
  })();

  const enviar = () => {
    if (falta) {
      setError(falta);
      return;
    }

    setError(null);

    ejecutar(async () => {
      if (editar) {
        const p = await salon.editarFuera(editar.id, {
          customerName: nombre.trim(),
          phone: celular.trim(),
          paymentMethod: pago,
          note: nota.trim(),
          items,
          ...(domicilio ? { address: direccion.trim(), neighborhood: (barrio ?? '').trim() } : {}),
        });
        avisar(`Pedido ${numPedido(p.id)} actualizado. Cocina ya ve el cambio`);
      } else if (destino.tipo === 'mesa') {
        await salon.pedirEnMesa(destino.mesa, items, nota);
        setLineas([]); // ya salió a cocina: se borra lo guardado de la mesa
        avisar(`Pedido enviado a cocina para la mesa ${destino.mesa}`);
      } else {
        const p = await salon.pedirFuera({
          type: destino.tipo,
          customerName: nombre.trim(),
          phone: celular.trim(),
          paymentMethod: pago,
          note: nota.trim(),
          items,
          ...(domicilio ? { address: direccion.trim(), neighborhood: barrio.trim() } : {}),
        });
        avisar(`Pedido ${numPedido(p.id)} de ${p.customerName} enviado a cocina`);
      }

      listo();
    }, setError);
  };

  return (
    <Hoja
      titulo={
        editar
          ? `Editar pedido ${numPedido(editar.id)}`
          : destino.tipo === 'mesa'
            ? `Pedido para la mesa ${destino.mesa}`
            : domicilio
              ? 'Nuevo domicilio'
              : 'Nuevo pedido para llevar'
      }
      icono={destino.tipo === 'mesa' ? 'mesa' : domicilio ? 'moto' : 'bolsa'}
      ancha
      cerrar={cerrar}
      pie={
        <>
          {/* El aviso va junto al botón: dentro del formulario quedaría escondido al hacer scroll. */}
          {error ? (
            <span className="falta-dato" role="alert">
              <Icono n="alerta" size={16} /> {error}
            </span>
          ) : (
            <span className="muted" style={{ marginRight: 'auto', alignSelf: 'center' }}>
              {unidades
                ? `${unidades} ${unidades === 1 ? 'producto' : 'productos'}`
                : 'Elige productos'}
            </span>
          )}
          <button
            className="btn btn-primario btn-grande"
            disabled={ocupado || !items.length || !cargado}
            onClick={enviar}
          >
            <Icono n={editar ? 'check' : 'fuego'} size={18} />{' '}
            {editar ? 'Guardar cambios' : 'Enviar a cocina'} · {dinero(total)}
          </button>
        </>
      }
    >
      <div className="form">
        {faltantes.length > 0 && (
          <p className="falta-dato" role="alert">
            <Icono n="alerta" size={16} /> Ya no está disponible: {faltantes.join(', ')}. Al
            guardar, sale del pedido.
          </p>
        )}
        {fuera && (
          <>
            <div className="fila">
              <Campo label="Nombre del cliente">
                <input
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  maxLength={60}
                  autoComplete="off"
                  autoFocus
                />
              </Campo>
              <Campo label={domicilio ? 'Celular' : 'Celular (opcional)'}>
                <input
                  value={celular}
                  onChange={(e) => setCelular(e.target.value)}
                  maxLength={20}
                  inputMode="tel"
                  placeholder="300 123 4567"
                  autoComplete="off"
                />
              </Campo>
            </div>
            {domicilio && (
              <div className="fila">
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
                    maxLength={80}
                    autoComplete="off"
                  />
                </Campo>
              </div>
            )}
          </>
        )}
        {/* Buscar y categorías quedan fijos arriba mientras se desliza la lista de productos. */}
        <div className="tomar-filtros">
          <label className="buscador">
            <Icono n="buscar" size={18} />
            <input
              type="search"
              placeholder="Buscar producto…"
              value={buscar}
              onChange={(e) => setBuscar(e.target.value)}
              autoFocus={!fuera}
            />
          </label>
          <div className="chips chips-lado" style={{ marginBottom: 0 }} ref={deslizarCats}>
            {cats.map((c) => (
              <button
                key={c}
                className={`${c === cat ? 'sel' : ''} ${c !== 'Todo' ? 'tono-' + categoria(c).tono : ''}`}
                onClick={() => setCat(c)}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
        {!productos ? (
          <div className="esqueleto" style={{ height: 200 }} />
        ) : (
          <div className="lista-scroll">
            {visibles.map((p) => (
              <div key={p.id} className="fila-producto">
                <Miniatura
                  src={p.imageUrl}
                  cat={p.category}
                  nombre={p.title}
                  desc={p.description}
                />
                <div className="info">
                  <strong>{p.title}</strong>
                  <span className="muted chico">{dinero(p.price)}</span>
                </div>
                {esPersonalizable(p) && (
                  <button
                    className="btn-icono"
                    onClick={() => setEligiendo(p)}
                    aria-label={`Personalizar ${p.title}`}
                    title="Sabor, adiciones o quitar ingredientes"
                  >
                    <Icono n="editar" size={17} />
                  </button>
                )}
                {deProducto(p.id) > 0 && simple(p) ? (
                  <Contador
                    valor={deProducto(p.id)}
                    cambiar={(v) =>
                      fijar(
                        lineas.findIndex((l) => l.p.id === p.id),
                        v,
                      )
                    }
                  />
                ) : (
                  <button
                    className="agregar"
                    onClick={() => (exigeEleccion(p) ? setEligiendo(p) : sumar(p, 1))}
                    aria-label={`Agregar ${p.title}`}
                  >
                    {deProducto(p.id) > 0 ? <b>{deProducto(p.id)}</b> : <Icono n="mas" />}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {lineas.length > 0 && (
          <div className="lleva-mesa">
            <span className="campo-label">Lo que lleva</span>
            {lineas.map((l, i) => {
              const abierta = notaAbierta === i;
              const sinNota = l.extra ? { ...l.extra, note: undefined } : null;

              return (
                <div key={i} className={`lleva-linea ${abierta ? 'con-nota' : ''}`}>
                  <div className="info">
                    <strong>{l.p.title}</strong>
                    <Frases c={sinNota} />
                    {!abierta && l.extra?.note?.trim() && (
                      <span className="lleva-nota-txt">Nota: {l.extra.note.trim()}</span>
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
                    className={`lleva-nota-btn ${l.extra?.note?.trim() ? 'tiene' : ''}`}
                    aria-expanded={abierta}
                    aria-label={`Nota para ${l.p.title}`}
                    title="Nota para este producto"
                    onClick={() => setNotaAbierta(abierta ? null : i)}
                  >
                    <Icono n="nota" size={18} />
                  </button>
                  <Contador valor={l.n} cambiar={(v) => fijar(i, v)} />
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
            })}
          </div>
        )}
        <label className="campo">
          <span className="campo-label">Indicaciones para la cocina</span>
          <input
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            maxLength={300}
            placeholder="Sin cebolla…"
          />
        </label>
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
      {eligiendo && (
        <ElegirOpciones
          p={eligiendo}
          cerrar={() => setEligiendo(null)}
          listo={(extra) => {
            sumar(eligiendo, 1, extra);
            setEligiendo(null);
          }}
        />
      )}
    </Hoja>
  );
}
