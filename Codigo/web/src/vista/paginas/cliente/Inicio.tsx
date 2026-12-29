import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { cuentas } from '../../../modelo/api/endpoints';
import type { Producto } from '../../../modelo/api/types';
import Comida, { elegirComida } from '../../componentes/tienda/Comida';
import Icono, { type NombreIcono } from '../../componentes/comunes/Icono';
import Pato from '../../componentes/comunes/Pato';
import IconoMaterial from '../../componentes/comunes/IconoMaterial';
import { enlaceGoogleMaps } from '../../componentes/comunes/SeleccionarEnMapa';
import { BuscadorSugerencias, Vitrina } from '../../componentes/tienda/Tienda';
import { Aviso } from '../../componentes/comunes/ui';
import { categoria } from '../../../modelo/reglas/categoria';
import { dinero } from '../../../modelo/reglas/format';
import { useDatos } from '../../../controlador/hooks/hooks';
import { sinTildes, type Tienda } from '../../../modelo/reglas/tienda';
import { useNegocio } from '../../../controlador/estado/negocio';
import { useSesion } from '../../../controlador/estado/sesion';
import { useTienda } from '../../../controlador/estado/tienda';

interface Banner {
  clave: string;
  antetitulo: string;
  titulo: string;
  texto: string;
  boton: string;
  tono: number;
  p: Producto;
  ir: () => void;
}

function armarBanners(t: Tienda, ir: (url: string) => void, ver: (p: Producto) => void): Banner[] {
  const cat = (re: RegExp) => t.categorias.find((c) => re.test(sinTildes(c.nombre)));
  const out: Banner[] = [];
  const salchi = cat(/familiar|compartir/) ?? cat(/salchi/);

  if (salchi)
    out.push({
      clave: 's',
      antetitulo: "Pa'l parche completo",
      titulo: 'Salchipapas para compartir',
      texto: 'Papa, salchicha, queso y todo lo bueno, en tamaño familiar.',
      boton: 'Ver salchipapas',
      tono: 2,
      p: salchi.muestra,
      ir: () => ir(`/productos?cat=${encodeURIComponent(salchi.nombre)}`),
    });

  const alas = cat(/^alas/);

  if (alas)
    out.push({
      clave: 'a',
      antetitulo: 'Combos',
      titulo: 'Alitas BBQ o miel mostaza',
      texto: 'De 6 a 24 alitas con papas a la francesa.',
      boton: 'Ver combos',
      tono: 3,
      p: alas.muestra,
      ir: () => ir(`/productos?cat=${encodeURIComponent(alas.nombre)}`),
    });

  const nuevo = t.nuevos[0];

  if (nuevo)
    out.push({
      clave: 'n',
      antetitulo: 'Nuevo en el menú',
      titulo: nuevo.title,
      texto: nuevo.description ?? 'Recién llegado a la carta.',
      boton: `Pedir por ${dinero(nuevo.price)}`,
      tono: 5,
      p: nuevo,
      ir: () => ver(nuevo),
    });

  const hamb = cat(/hambur/);

  if (hamb)
    out.push({
      clave: 'h',
      antetitulo: 'Hechas al momento',
      titulo: 'Hamburguesas artesanales',
      texto: 'Carne de la casa, cebolla caramelizada y ripio.',
      boton: 'Ver hamburguesas',
      tono: 0,
      p: hamb.muestra,
      ir: () => ir(`/productos?cat=${encodeURIComponent(hamb.nombre)}`),
    });

  return out;
}

function Carrusel({ banners }: { banners: Banner[] }) {
  const [i, setI] = useState(0);
  const pausa = useRef(false);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || banners.length < 2) return;

    const t = setInterval(() => {
      if (!pausa.current && !document.hidden) setI((x) => (x + 1) % banners.length);
    }, 5500);
    return () => clearInterval(t);
  }, [banners.length]);

  const b = banners[i];
  if (!b) return null;

  return (
    <section
      className={`carrusel tono-${b.tono}`}
      onMouseEnter={() => (pausa.current = true)}
      onMouseLeave={() => (pausa.current = false)}
      aria-roledescription="carrusel"
    >
      <div key={b.clave} className="carrusel-slide">
        <div className="carrusel-texto">
          <span className="antetitulo">{b.antetitulo}</span>
          <h1>{b.titulo}</h1>
          <p>{b.texto}</p>
          <button className="btn btn-primario btn-grande" onClick={b.ir}>
            {b.boton} <Icono n="flecha" size={18} />
          </button>
        </div>
        <div className="carrusel-arte" aria-hidden>
          <span className="carrusel-circulo" />
          <Comida e={elegirComida(b.p.title, b.p.category, b.p.description)} size="100%" />
        </div>
      </div>
      <div className="carrusel-controles">
        <button
          className="flecha-vitrina"
          onClick={() => setI((i - 1 + banners.length) % banners.length)}
          aria-label="Anterior"
        >
          <Icono n="atras" size={18} />
        </button>
        <div className="puntos" role="tablist">
          {banners.map((x, k) => (
            <button
              key={x.clave}
              role="tab"
              aria-selected={k === i}
              aria-label={x.titulo}
              className={k === i ? 'sel' : ''}
              onClick={() => setI(k)}
            />
          ))}
        </div>
        <button
          className="flecha-vitrina"
          onClick={() => setI((i + 1) % banners.length)}
          aria-label="Siguiente"
        >
          <Icono n="flecha" size={18} />
        </button>
      </div>
    </section>
  );
}

const VENTAJAS: { icono: NombreIcono; titulo: string; texto: string }[] = [
  { icono: 'moto', titulo: 'Domicilio', texto: 'Te lo llevamos a la casa' },
  { icono: 'bolsa', titulo: 'Para recoger', texto: 'Pide y pasa por él' },
  { icono: 'mesa', titulo: 'En la mesa', texto: 'Pide desde tu mesa' },
  { icono: 'reloj', titulo: 'Sigue tu pedido', texto: 'Mira cada paso en vivo' },
];

// Inicio del cliente, estilo tienda en línea: banners, categorías y vitrinas.
export default function Inicio() {
  const { tienda, error, recargar, ver } = useTienda();
  const { negocio } = useNegocio();
  const { rol, sesion } = useSesion();
  const ir = useNavigate();

  const historial = useDatos(
    () => (rol === 'cliente' ? cuentas.misPedidos() : Promise.resolve([])),
    0,
    [rol],
  );

  const banners = useMemo(() => (tienda ? armarBanners(tienda, ir, ver) : []), [tienda, ir, ver]);

  const otraVez = useMemo(() => {
    if (!tienda || !historial.datos) return [];
    const ids = new Map<number, number>();

    for (const o of historial.datos)
      for (const it of o.items) ids.set(it.productId, (ids.get(it.productId) ?? 0) + it.quantity);

    return [...ids.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => tienda.todos.find((p) => p.id === id))
      .filter(Boolean)
      .slice(0, 10) as Producto[];
  }, [tienda, historial.datos]);

  const catalogo = (params = '') => ir(`/productos${params}`);

  return (
    <div className="inicio-tienda">
      {negocio && !negocio.online && (
        <Aviso tipo="info">
          <Pato tam={46} className="pato-aviso" /> Estamos cerrados ahora. Puedes mirar el menú.
          {negocio.hours ? ` Horario: ${negocio.hours.replace(/\.$/, '')}.` : ''}
        </Aviso>
      )}
      {error && (
        <Aviso>
          {error}{' '}
          <button className="btn btn-texto btn-chico" onClick={recargar}>
            Reintentar
          </button>
        </Aviso>
      )}

      <BuscadorSugerencias grande className="solo-movil" placeholder="¿Qué se te antoja hoy?" />

      {!tienda ? (
        <>
          <div className="esqueleto" style={{ height: 300, borderRadius: 32 }} />
          <div className="vitrina-pista" style={{ marginTop: 24 }}>
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="esqueleto" style={{ height: 300, minWidth: 220 }} />
            ))}
          </div>
        </>
      ) : (
        <>
          {sesion?.user?.name && rol === 'cliente' && (
            <p className="saludo-cliente">
              ¡Quiubo, <strong>{sesion.user.name.split(' ')[0]}</strong>! ¿Qué pedimos hoy?
            </p>
          )}
          <Carrusel banners={banners} />

          <section className="categorias-redondas" aria-label="Categorías">
            {tienda.categorias.map((c, i) => {
              const tono = categoria(c.nombre).tono;

              return (
                <button
                  key={c.nombre}
                  className={`cat-redonda tono-${tono}`}
                  style={{ '--i': i } as CSSProperties}
                  onClick={() => catalogo(`?cat=${encodeURIComponent(c.nombre)}`)}
                >
                  <span className="cat-circulo">
                    <Comida
                      e={elegirComida(c.muestra.title, c.muestra.category, c.muestra.description)}
                      size="78%"
                    />
                  </span>
                  <strong>{c.nombre}</strong>
                  <small>{c.n} productos</small>
                </button>
              );
            })}
          </section>

          <div className="ventajas">
            {VENTAJAS.map((v) => (
              <div key={v.titulo} className="ventaja">
                <span>
                  <Icono n={v.icono} size={20} />
                </span>
                <div>
                  <strong>{v.titulo}</strong>
                  <small>{v.texto}</small>
                </div>
              </div>
            ))}
          </div>

          {otraVez.length > 0 && (
            <Vitrina
              titulo="Pide otra vez"
              sub="Lo que ya has pedido antes"
              icono="repetir"
              tono={4}
              productos={otraVez}
            />
          )}
          <Vitrina
            titulo="Los más cargados"
            sub="Los que traen más de todo"
            icono="fuego"
            tono={0}
            productos={tienda.cargados}
            verTodo={() => catalogo('?tag=cargado')}
          />
          <Vitrina
            titulo="Nuevos en el menú"
            sub="Lo último que llegó a la carta"
            icono="estrella"
            tono={5}
            productos={tienda.nuevos}
            verTodo={() => catalogo('?orden=nuevos')}
          />

          <section className="promo-doble">
            <button className="promo tono-2" onClick={() => catalogo('?tag=compartir')}>
              <div>
                <span className="antetitulo">Para el parche</span>
                <h3>Todo para compartir</h3>
                <span className="enlace">
                  Ver opciones <Icono n="flecha" size={16} />
                </span>
              </div>
              <Comida e={{ tipo: 'salchipapa' }} size={130} />
            </button>
            <button
              className="promo tono-5"
              onClick={() =>
                catalogo(
                  `?cat=${encodeURIComponent(tienda.categorias.find((c) => /bebid/i.test(c.nombre))?.nombre ?? '')}`,
                )
              }
            >
              <div>
                <span className="antetitulo">Bien frías</span>
                <h3>Bebidas y jarras</h3>
                <span className="enlace">
                  Ver bebidas <Icono n="flecha" size={16} />
                </span>
              </div>
              <Comida e={{ tipo: 'jarra', color: '#f7b552' }} size={130} />
            </button>
          </section>

          <Vitrina
            titulo="Para compartir"
            sub="Familiares, combos y porciones grandes"
            icono="personas"
            tono={2}
            productos={tienda.compartir}
            verTodo={() => catalogo('?tag=compartir')}
          />
          <Vitrina
            titulo="Antojos por menos de $15.000"
            sub="Ricos y sin gastar mucho"
            icono="billete"
            tono={3}
            productos={tienda.economicos}
            verTodo={() => catalogo('?orden=menor')}
          />

          <div className="cierre-tienda">
            <div>
              <h2>¿Quieres ver todo?</h2>
              <p className="muted">
                {tienda.todos.length} productos con filtros por categoría y precio.
              </p>
            </div>
            <button className="btn btn-primario btn-grande" onClick={() => catalogo()}>
              Ver todo el menú <Icono n="flecha" size={18} />
            </button>
          </div>

          {negocio && (negocio.whatsapp || negocio.address) && (
            <section className="contacto-local" aria-label="Contacto del restaurante">
              {negocio.address && (
                <a
                  className="contacto-dir"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={
                    negocio.location
                      ? enlaceGoogleMaps(negocio.location)
                      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${negocio.name}, ${negocio.address}, ${negocio.city}`)}`
                  }
                >
                  <IconoMaterial n="lugar" size={20} /> {negocio.address}
                  {negocio.city ? `, ${negocio.city}` : ''} <small>Ver en Google Maps</small>
                </a>
              )}
              {negocio.whatsapp && (
                <a
                  className="btn btn-whatsapp"
                  href={`https://wa.me/${negocio.whatsapp}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <IconoMaterial n="chat" size={20} /> Escríbenos por WhatsApp
                </a>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
