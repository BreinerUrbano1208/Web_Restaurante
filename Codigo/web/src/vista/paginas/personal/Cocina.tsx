import { useEffect, useMemo, useRef, useState } from 'react';
import { pedidos, salon } from '../../../modelo/api/endpoints';
import type { Estado, Pedido } from '../../../modelo/api/types';
import { avisar } from '../../componentes/comunes/Avisos';
import Icono, { type NombreIcono } from '../../componentes/comunes/Icono';
import Pato from '../../componentes/comunes/Pato';
import Deslizar from '../../componentes/comunes/Deslizar';
import Comanda from '../../componentes/pedidos/Comanda';
import { Aviso } from '../../componentes/comunes/ui';
import { numPedido } from '../../../modelo/reglas/format';
import { useAccion, useDatos } from '../../../controlador/hooks/hooks';
import {
  anotarCancelado,
  cambiosDe,
  huellaDe,
  marcarVistas,
  NOTA_CAMBIADA,
} from '../../../modelo/reglas/notasCocina';
import { agruparPorMesa, esAgregado } from '../../../modelo/reglas/mesas';
import { porSalida } from '../../../modelo/reglas/ordenPedidos';

const COLUMNAS: {
  estado: Estado;
  titulo: string;
  clase: string;
  icono: NombreIcono;
  vacio: string;
  siguiente?: Estado;
  boton?: string;
  botonIcono?: NombreIcono;
}[] = [
  {
    estado: 'RECIBIDO',
    titulo: 'Nuevos',
    clase: 'col-nuevos',
    icono: 'campana',
    vacio: 'Sin pedidos nuevos',
    siguiente: 'EN_PREPARACION',
    boton: 'Empezar',
    botonIcono: 'fuego',
  },
  {
    estado: 'EN_PREPARACION',
    titulo: 'En la plancha',
    clase: 'col-preparando',
    icono: 'fuego',
    vacio: 'Nada en preparación',
    siguiente: 'LISTO',
    boton: 'Listo',
    botonIcono: 'check',
  },
  {
    estado: 'LISTO',
    titulo: 'Listos para entregar',
    clase: 'col-listos',
    icono: 'check',
    vacio: 'Nada esperando',
  },
];

// Pantalla de cocina: se actualiza sola cada 5 s y suena cuando entra un pedido nuevo.
export default function Cocina() {
  const { datos, setDatos, error, cargando } = useDatos(() => pedidos.activos(), 5000);
  const { ocupado, ejecutar } = useAccion();

  const enCocina = (datos ?? [])
    .filter((p) => ['RECIBIDO', 'EN_PREPARACION', 'LISTO'].includes(p.status))
    .sort((a, b) => a.createdAt - b.createdAt);

  // Una mesa con varios pedidos va en una sola comanda: el botón los avanza todos juntos.
  const avanzar = (ps: Pedido[], a: Estado) =>
    ejecutar(async () => {
      const rs = await Promise.allSettled(ps.map((p) => pedidos.cambiarEstado(p.id, a)));

      const hechos = new Map(
        rs.flatMap((r) => (r.status === 'fulfilled' ? [[r.value.id, r.value] as const] : [])),
      );
      setDatos((ds) => (ds ?? []).map((x) => hechos.get(x.id) ?? x));
      const fallo = rs.findIndex((r) => r.status === 'rejected');

      if (fallo >= 0)
        throw new Error(
          `El pedido ${numPedido(ps[fallo].id)} no se pudo actualizar. Intenta de nuevo.`,
        );

      const quien = ps.length > 1 ? `Mesa ${ps[0].tableNumber}` : numPedido(ps[0].id);
      avisar(a === 'LISTO' ? `${quien} listo para entregar` : `${quien} a la plancha`);
    });

  // Timbre: llama al mesero. Se puede volver a tocar a los 0,1 s; "Mesero avisado" se ve un momento.
  const [avisado, setAvisado] = useState(false);

  useEffect(() => {
    if (!avisado) return;
    const t = setTimeout(() => setAvisado(false), 100);
    return () => clearTimeout(t);
  }, [avisado]);

  // No espera la respuesta del servidor: así el botón queda libre enseguida.
  const timbre = () => {
    setAvisado(true);

    salon
      .tocarTimbre()
      .then(() => avisar('Avisamos a meseros, caja y administrador'))
      .catch(() =>
        avisar('No se pudo llamar al mesero. Revisa la conexión e intenta de nuevo.', 'error'),
      );
  };

  // Si a un pedido que ya está aquí le cambian una observación o le quitan un producto: suena la campana y la comanda queda resaltada hasta tocar «Visto».
  const [vistos, setVistos] = useState(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cambiadas = useMemo(
    () =>
      cambiosDe(
        (datos ?? []).filter((p) => p.status === 'RECIBIDO' || p.status === 'EN_PREPARACION'),
      ),
    [datos, vistos],
  );
  const sonaron = useRef<Map<number, string> | null>(null);

  useEffect(() => {
    if (!datos) return;
    const antes = sonaron.current;
    const ahora = new Map(datos.map((p) => [p.id, huellaDe(p)]));
    sonaron.current = ahora;

    if (
      antes &&
      [...cambiadas.keys()].some((id) => antes.has(id) && antes.get(id) !== ahora.get(id))
    )
      window.dispatchEvent(new Event(NOTA_CAMBIADA));
  }, [datos, cambiadas]);

  // Si cancelan un pedido de una mesa que tiene otro aquí, la comanda que queda dice qué ya no va.
  const enFuego = useRef<Pedido[]>([]);

  useEffect(() => {
    if (!datos) return;

    const ahora = datos.filter(
      (p) => p.type === 'mesa' && (p.status === 'RECIBIDO' || p.status === 'EN_PREPARACION'),
    );

    const faltan = enFuego.current
      .filter((p) => !datos.some((x) => x.id === p.id))
      .flatMap((p) => {
        const queda = ahora.find((x) => x.tableNumber === p.tableNumber);
        return queda ? [{ p, queda }] : [];
      });
    enFuego.current = ahora;
    if (!faltan.length) return;

    pedidos
      .novedades()
      .then((ns) => {
        const cancelados = faltan.filter(({ p }) =>
          ns.some((x) => x.id === p.id && x.status === 'CANCELADO'),
        );
        for (const { p, queda } of cancelados) anotarCancelado(p, queda);
        if (cancelados.length) setVistos((v) => v + 1);
      })
      .catch(() => {
        /* sin conexión: el sonido de cancelado ya avisa */
      });
  }, [datos]);

  const cuantos = (e: Estado) => enCocina.filter((p) => p.status === e).length;

  return (
    <div className="cocina">
      <div className="encabezado">
        <div>
          <h1>Cocina</h1>
          <p className="sub">
            Se actualiza sola y suena cuando entra un pedido. Por preparar: primero los más
            antiguos. Listos: primero los que acaban de salir.
          </p>
        </div>
        <button
          className={`btn btn-primario timbre-btn ${avisado ? 'avisado' : ''}`}
          onClick={timbre}
          disabled={avisado}
        >
          <Icono n={avisado ? 'check' : 'campana'} size={20} />
          {avisado ? 'Mesero avisado' : 'Llamar mesero'}
        </button>
        <div className="cocina-resumen">
          <span className="estado-RECIBIDO">{cuantos('RECIBIDO')} nuevos</span>
          <span className="estado-EN_PREPARACION">{cuantos('EN_PREPARACION')} preparando</span>
          <span className="estado-LISTO">{cuantos('LISTO')} listos</span>
        </div>
      </div>
      {error && <Aviso>{error}</Aviso>}
      <div className="tablero">
        {COLUMNAS.map((c) => {
          const lista = enCocina.filter((p) => p.status === c.estado);
          if (c.estado === 'LISTO') lista.sort(porSalida);

          return (
            <section key={c.estado} className={`columna ${c.clase}`}>
              <div className="columna-cabeza">
                <span className="ico">
                  <Icono n={c.icono} size={19} />
                </span>
                <h2>{c.titulo}</h2>
                <span className="n">{lista.length}</span>
              </div>
              {cargando && !datos && <div className="esqueleto" style={{ height: 180 }} />}
              {datos && lista.length === 0 && (
                <div className="columna-vacia">
                  {c.estado === 'RECIBIDO' ? <Pato tam={84} /> : <Icono n={c.icono} size={28} />}
                  {c.vacio}
                </div>
              )}
              {agruparPorMesa(lista).map((g) => (
                <Comanda
                  key={g.map((p) => p.id).join('-')}
                  ps={g}
                  cambios={g.flatMap((p) => cambiadas.get(p.id) ?? [])}
                  cambiosVistos={() => {
                    marcarVistas(g);
                    setVistos((v) => v + 1);
                  }}
                  agregados={new Set(g.filter((p) => esAgregado(p, enCocina)).map((p) => p.id))}
                >
                  {c.siguiente &&
                    (c.siguiente === 'LISTO' ? (
                      <Deslizar
                        texto="Desliza: pedido listo"
                        icono="check"
                        tono="ok"
                        disabled={ocupado}
                        alConfirmar={() => avanzar(g, 'LISTO')}
                      />
                    ) : (
                      <button
                        className="btn btn-primario btn-siguiente"
                        disabled={ocupado}
                        onClick={() => avanzar(g, c.siguiente!)}
                      >
                        {c.boton}
                      </button>
                    ))}
                </Comanda>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
