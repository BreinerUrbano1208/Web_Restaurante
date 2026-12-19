import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { Rol } from './api/types';
import { AvisosProvider } from './components/Avisos';
import Layout from './components/Layout';
import Historial from './pages/admin/Historial';
import JornadaDetalle from './pages/admin/JornadaDetalle';
import Mesas from './pages/admin/Mesas';
import Negocio from './pages/admin/Negocio';
import Panel from './pages/admin/Panel';
import Personal from './pages/admin/Personal';
import Productos from './pages/admin/Productos';
import Carrito from './pages/cliente/Carrito';
import Catalogo from './pages/cliente/Catalogo';
import Inicio from './pages/cliente/Inicio';
import MisPedidos from './pages/cliente/MisPedidos';
import Perfil from './pages/cliente/Perfil';
import Entrar from './pages/Entrar';
import Caja from './pages/personal/Caja';
import Cocina from './pages/personal/Cocina';
import Fuera from './pages/personal/Fuera';
import CobroPedido from './pages/personal/CobroPedido';
import PedidoFuera from './pages/personal/PedidoFuera';
import MesaCuenta from './pages/personal/MesaCuenta';
import Pedidos from './pages/personal/Pedidos';
import Reservas from './pages/personal/Reservas';
import Salon from './pages/personal/Salon';
import { CarritoProvider } from './state/carrito';
import { NegocioProvider } from './state/negocio';
import { inicioDe, SesionProvider, useSesion } from './state/sesion';
import { TiendaProvider } from './state/tienda';

// Solo deja pasar a los roles indicados (igual que requireRole en el servidor).
function Solo({ roles, children }: { roles: Rol[]; children: ReactNode }) {
  const { rol } = useSesion();
  const desde = useLocation().pathname;
  if (!rol) return <Navigate to="/entrar" replace state={{ desde }} />;
  if (!roles.includes(rol)) return <Navigate to={inicioDe(rol)} replace />;
  return <>{children}</>;
}

function Arranque() {
  const { rol } = useSesion();
  return <Navigate to={rol ? inicioDe(rol) : '/menu'} replace />;
}

const SALON: Rol[] = ['mesero', 'cajero', 'admin'];
const CAJA: Rol[] = ['cajero', 'admin'];
const ADMIN: Rol[] = ['admin'];

export default function App() {
  return (
    <AvisosProvider>
    <SesionProvider>
      <NegocioProvider>
        <CarritoProvider>
          <BrowserRouter>
            <TiendaProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Arranque />} />
                <Route path="entrar" element={<Entrar />} />
                <Route path="menu" element={<Inicio />} />
                <Route path="productos" element={<Catalogo />} />
                <Route path="carrito" element={<Carrito />} />
                <Route path="mis-pedidos" element={<Solo roles={['cliente']}><MisPedidos /></Solo>} />
                <Route path="perfil" element={<Solo roles={['cliente']}><Perfil /></Solo>} />

                <Route path="cocina" element={<Solo roles={['cocina', 'admin']}><Cocina /></Solo>} />
                <Route path="pedidos" element={<Solo roles={CAJA}><Pedidos /></Solo>} />
                <Route path="caja" element={<Solo roles={CAJA}><Caja /></Solo>} />
                <Route path="salon" element={<Solo roles={SALON}><Salon /></Solo>} />
                <Route path="mesa/:numero" element={<Solo roles={SALON}><MesaCuenta /></Solo>} />
                <Route path="fuera/:tipo" element={<Solo roles={SALON}><Fuera /></Solo>} />
                <Route path="fuera/:tipo/nuevo" element={<Solo roles={SALON}><PedidoFuera /></Solo>} />
                <Route path="fuera/:tipo/:id/editar" element={<Solo roles={SALON}><PedidoFuera /></Solo>} />
                <Route path="fuera/:tipo/:id" element={<Solo roles={CAJA}><CobroPedido /></Solo>} />
                <Route path="reservas" element={<Solo roles={SALON}><Reservas /></Solo>} />

                <Route path="admin" element={<Solo roles={ADMIN}><Panel /></Solo>} />
                <Route path="admin/productos" element={<Solo roles={ADMIN}><Productos /></Solo>} />
                <Route path="admin/mesas" element={<Solo roles={ADMIN}><Mesas /></Solo>} />
                <Route path="admin/personal" element={<Solo roles={ADMIN}><Personal /></Solo>} />
                <Route path="admin/historial" element={<Solo roles={ADMIN}><Historial /></Solo>} />
                <Route path="admin/historial/:id" element={<Solo roles={ADMIN}><JornadaDetalle /></Solo>} />
                <Route path="admin/negocio" element={<Solo roles={ADMIN}><Negocio /></Solo>} />
                <Route path="*" element={<Arranque />} />
              </Route>
            </Routes>
            </TiendaProvider>
          </BrowserRouter>
        </CarritoProvider>
      </NegocioProvider>
    </SesionProvider>
    </AvisosProvider>
  );
}
