import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import type { Rol } from '../../../modelo/api/types';
import { ROL } from '../../../modelo/reglas/format';
import { useCarrito } from '../../../controlador/estado/carrito';
import { useNegocio } from '../../../controlador/estado/negocio';
import { useSesion } from '../../../controlador/estado/sesion';
import { useTienda } from '../../../controlador/estado/tienda';
import { BuscadorSugerencias } from '../tienda/Tienda';
import { categoria } from '../../../modelo/reglas/categoria';
import Icono, { type NombreIcono } from './Icono';
import ActivarAvisos from './ActivarAvisos';
import Sonidos from './Sonidos';
import { desactivarAvisos } from '../../../controlador/navegador/avisosWeb';
import { useDeslizarLado } from '../../../controlador/hooks/deslizarLado';

// Menú según el rol (las mismas pestañas que AppRoot.kt).
const MENU: Record<Rol | 'anonimo', { a: string; texto: string; icono: NombreIcono }[]> = {
  anonimo: [
    { a: '/menu', texto: 'Inicio', icono: 'casa' },
    { a: '/productos', texto: 'Menú', icono: 'cubiertos' },
  ],
  cliente: [
    { a: '/menu', texto: 'Inicio', icono: 'casa' },
    { a: '/productos', texto: 'Menú', icono: 'cubiertos' },
    { a: '/mis-pedidos', texto: 'Mis pedidos', icono: 'bolsa' },
    { a: '/perfil', texto: 'Perfil', icono: 'usuario' },
  ],
  cocina: [{ a: '/cocina', texto: 'Cocina', icono: 'fuego' }],
  mesero: [
    { a: '/salon', texto: 'Mis mesas', icono: 'mesa' },
    { a: '/reservas', texto: 'Reservas', icono: 'calendario' },
  ],
  cajero: [
    { a: '/pedidos', texto: 'Pedidos', icono: 'bolsa' },
    { a: '/salon', texto: 'Mesas', icono: 'mesa' },
    { a: '/caja', texto: 'Caja', icono: 'billete' },
    { a: '/reservas', texto: 'Reservas', icono: 'calendario' },
  ],
  admin: [
    { a: '/admin', texto: 'Inicio', icono: 'casa' },
    { a: '/pedidos', texto: 'Pedidos', icono: 'bolsa' },
    { a: '/cocina', texto: 'Cocina', icono: 'fuego' },
    { a: '/salon', texto: 'Mesas', icono: 'mesa' },
    { a: '/caja', texto: 'Caja', icono: 'billete' },
    { a: '/admin/negocio', texto: 'Configuración', icono: 'ajustes' },
  ],
};

// Menú izquierdo del administrador en PC: todos los apartados, separados en el día a día y la configuración.
const MENU_ADMIN: {
  grupo: string | null;
  enlaces: { a: string; texto: string; icono: NombreIcono }[];
}[] = [
  { grupo: null, enlaces: [{ a: '/admin', texto: 'Inicio', icono: 'casa' }] },
  {
    grupo: 'El día',
    enlaces: [
      { a: '/pedidos', texto: 'Pedidos', icono: 'bolsa' },
      { a: '/cocina', texto: 'Cocina', icono: 'fuego' },
      { a: '/salon', texto: 'Mesas', icono: 'mesa' },
      { a: '/caja', texto: 'Caja', icono: 'billete' },
      { a: '/reservas', texto: 'Reservas', icono: 'calendario' },
    ],
  },
  {
    grupo: 'El negocio',
    enlaces: [{ a: '/admin/negocio', texto: 'Configuración', icono: 'ajustes' }],
  },
];

/** Nombre de la marca: el apóstrofo de “e'” va en coral. */
// Como en el logo: la primera palabra ("Chimba") en amarillo neón y el resto en blanco/tinta.
function NombreMarca({ nombre }: { nombre: string }) {
  const i = nombre.indexOf(' ');

  if (i < 0)
    return (
      <span className="marca-nombre">
        <span className="mn-1">{nombre}</span>
      </span>
    );

  return (
    <span className="marca-nombre">
      <span className="mn-1">{nombre.slice(0, i)}</span>{' '}
      <span className="mn-2">{nombre.slice(i + 1)}</span>
    </span>
  );
}

export default function Layout() {
  const { sesion, rol, salir } = useSesion();
  const { negocio } = useNegocio();
  const { unidades, vaciar } = useCarrito();
  const ir = useNavigate();
  const ubicacion = useLocation();

  // Pantallas que viven dentro de una sección del menú: el menú marca la sección de donde se llegó.
  const seccion = /^\/(mesa|fuera)\//.test(ubicacion.pathname)
    ? '/salon'
    : /^\/admin\/(productos|mesas|personal|historial)/.test(ubicacion.pathname)
      ? '/admin/negocio'
      : null;

  const marcar =
    (a: string) =>
    ({ isActive }: { isActive: boolean }) =>
      isActive || a === seccion ? 'activa' : '';

  const { pathname } = ubicacion;
  const { abrirCarrito, tienda } = useTienda();
  const busqueda = new URLSearchParams(ubicacion.search);
  const cats = pathname === '/productos' ? busqueda.getAll('cat') : [];
  const catActiva = cats.length === 1 ? cats[0] : null;
  const enlaces = MENU[rol ?? 'anonimo'];
  // En la página de entrar solo va el nombre del restaurante: nada de menús que distraigan.
  const enEntrar = pathname === '/entrar';
  const esCliente = (!rol || rol === 'cliente') && !enEntrar;
  // El carrito solo se muestra con la sesión iniciada; sin sesión: Inicio, Menú y Entrar.
  const conCarrito = esCliente && !!sesion;

  // En el celular, si hay pocas secciones, van en una barra fija abajo (más fácil con el pulgar).
  const abajoLista = conCarrito
    ? [...enlaces, { a: '/carrito', texto: 'Carrito', icono: 'carrito' as NombreIcono }]
    : esCliente
      ? [...enlaces, { a: '/entrar', texto: 'Entrar', icono: 'usuario' as NombreIcono }]
      : enlaces;
  const abajo = !enEntrar && abajoLista.length >= 2 && abajoLista.length <= 5;
  const deslizarSecciones = useDeslizarLado<HTMLElement>();
  const deslizarCategorias = useDeslizarLado<HTMLDivElement>();

  // Botón de regresar en las pantallas que no son "de inicio" para ese rol.
  // (La cuenta de una mesa y el detalle de una jornada ya traen el suyo.)
  const volver =
    rol === 'admin' &&
    pathname !== '/admin' &&
    !pathname.startsWith('/admin/historial/') &&
    !pathname.startsWith('/mesa/')
      ? /^\/admin\/(productos|mesas|personal|historial)$/.test(pathname)
        ? { a: '/admin/negocio', texto: 'Volver a Configuración' }
        : { a: '/admin', texto: 'Volver al panel' }
      : esCliente && pathname === '/carrito'
        ? { a: '/productos', texto: 'Seguir viendo el menú' }
        : null;

  return (
    <div
      className={`app ${abajo ? 'con-nav-abajo' : ''} ${esCliente || enEntrar ? 'es-cliente' : 'es-personal'} ${rol === 'admin' ? 'con-menu-lado' : ''}`}
    >
      {rol === 'admin' && (
        <nav className="menu-lado" aria-label="Apartados del administrador">
          {MENU_ADMIN.map((g) => (
            <div key={g.grupo ?? 'inicio'} className="menu-lado-grupo">
              {g.grupo && <span className="menu-lado-titulo">{g.grupo}</span>}
              {g.enlaces.map((e) => (
                <NavLink key={e.a} to={e.a} end={e.a === '/admin'} className={marcar(e.a)}>
                  <Icono n={e.icono} size={19} /> {e.texto}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      )}
      <header className="barra">
        <div className="barra-fila">
          <NavLink to="/" className="marca">
            <img className="marca-logo" src="/logo-chimba.png" alt="" width={40} height={40} />
            <NombreMarca nombre={negocio?.name || "Chimba e' Parche"} />
            {negocio && (
              <span
                className={`punto ${(esCliente ? negocio.online : negocio.open) ? 'abierto' : 'cerrado'}`}
              >
                {(esCliente ? negocio.online : negocio.open) ? 'Abierto' : 'Cerrado'}
              </span>
            )}
          </NavLink>
          {esCliente && (
            <BuscadorSugerencias
              className="buscador-barra solo-pc"
              placeholder="Busca hamburguesas, salchipapas, bebidas…"
            />
          )}
          {enEntrar ? (
            <NavLink to="/menu" className="btn btn-borde btn-ver-menu" aria-label="Ver el menú">
              <Icono n="atras" size={18} /> <span className="vm-largo">Ver el menú</span>
              <span className="vm-corto">Menú</span>
            </NavLink>
          ) : (
            <div className="barra-derecha">
              {conCarrito && (
                <button
                  className="btn btn-coral carrito-btn"
                  aria-label={`Carrito, ${unidades} productos`}
                  onClick={abrirCarrito}
                >
                  <Icono n="carrito" size={18} /> <span>Carrito</span>
                  {unidades > 0 && (
                    <span key={unidades} className="burbuja">
                      {unidades}
                    </span>
                  )}
                </button>
              )}
              {sesion ? (
                <>
                  <span className="quien">
                    {sesion.user?.name ?? ROL[sesion.role]}
                    <small>{ROL[sesion.role]}</small>
                  </span>
                  <button
                    className="btn-icono"
                    aria-label="Salir"
                    title="Salir"
                    onClick={async () => {
                      // Este navegador deja de recibir los avisos de esta cuenta (máximo 1,5 s de espera).
                      await Promise.race([
                        desactivarAvisos().catch(() => {}),
                        new Promise((r) => setTimeout(r, 1500)),
                      ]);
                      vaciar();
                      salir();
                      ir('/');
                    }}
                  >
                    <Icono n="salir" />
                  </button>
                </>
              ) : (
                <NavLink to="/entrar" className="btn btn-primario">
                  Entrar
                </NavLink>
              )}
            </div>
          )}
        </div>
        {esCliente ? (
          <nav className="pestanas pestanas-tienda" aria-label="Secciones">
            <div className="zona-secciones">
              {enlaces.map((e) => (
                <NavLink
                  key={e.a}
                  to={e.a}
                  className={({ isActive }) =>
                    isActive && !(e.a === '/productos' && catActiva) ? 'activa' : ''
                  }
                >
                  <Icono n={e.icono} size={16} /> {e.texto}
                </NavLink>
              ))}
            </div>
            {tienda && (
              <div className="zona-categorias" aria-label="Categorías" ref={deslizarCategorias}>
                {tienda.categorias.map((c) => {
                  const k = categoria(c.nombre);

                  return (
                    <Link
                      key={c.nombre}
                      to={`/productos?cat=${encodeURIComponent(c.nombre)}`}
                      className={`cat-rapida tono-${k.tono} ${catActiva === c.nombre ? 'activa' : ''}`}
                    >
                      <span className="ico">
                        <Icono n={k.icono} size={14} />
                      </span>
                      {c.nombre}
                    </Link>
                  );
                })}
              </div>
            )}
            {negocio?.hours && (
              <span className="zona-horario">
                <Icono n="reloj" size={15} /> {negocio.hours}
              </span>
            )}
          </nav>
        ) : (
          // El administrador no lleva pestañas: entra a cada apartado desde los iconos del Inicio y vuelve con "Volver al panel".
          !enEntrar &&
          rol !== 'admin' &&
          enlaces.length > 1 && (
            <nav className="pestanas" aria-label="Secciones" ref={deslizarSecciones}>
              {enlaces.map((e) => (
                <NavLink key={e.a} to={e.a} end={e.a === '/admin'} className={marcar(e.a)}>
                  <Icono n={e.icono} size={16} /> {e.texto}
                </NavLink>
              ))}
            </nav>
          )
        )}
      </header>
      <main className="contenido">
        {!enEntrar && <ActivarAvisos />}
        {/* El administrador oye lo de cocina en la pantalla de Cocina y lo del cajero en las demás. */}
        {!enEntrar && rol && rol !== 'cliente' && (
          <Sonidos
            key={rol}
            rol={rol !== 'admin' ? rol : pathname === '/cocina' ? 'cocina' : 'cajero'}
          />
        )}
        <div key={pathname} className="entra">
          {volver && (
            <Link
              to={volver.a}
              className={`btn btn-texto volver ${rol === 'admin' ? 'solo-sin-menu-lado' : ''}`}
            >
              <Icono n="atras" size={18} /> {volver.texto}
            </Link>
          )}
          <Outlet />
        </div>
      </main>
      {abajo && (
        <nav className="nav-abajo" aria-label="Secciones">
          {abajoLista.map((e) =>
            e.a === '/carrito' ? (
              <button key="carrito" onClick={abrirCarrito}>
                <span className="nav-ico">
                  <Icono n="carrito" size={20} />
                </span>
                Carrito
                {unidades > 0 && (
                  <span key={unidades} className="burbuja">
                    {unidades}
                  </span>
                )}
              </button>
            ) : (
              <NavLink key={e.a} to={e.a} className={marcar(e.a)}>
                <span className="nav-ico">
                  <Icono n={e.icono} size={20} />
                </span>
                {e.texto}
              </NavLink>
            ),
          )}
        </nav>
      )}
    </div>
  );
}
