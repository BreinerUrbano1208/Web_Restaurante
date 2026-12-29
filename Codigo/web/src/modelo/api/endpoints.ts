// Una función por cada ruta del servidor (equivalente a ProductsApi.kt de la app Android).
import { api } from './client';
import type {
  Alerta,
  CuentaMesa,
  Estado,
  Jornada,
  Mesa,
  MesaPublica,
  MetodoPago,
  Negocio,
  Novedad,
  NegocioAdmin,
  PanelSalon,
  Timbre,
  Pedido,
  Producto,
  Repartidor,
  Reserva,
  Rol,
  Sesion,
  TipoPedido,
  Usuario,
} from './types';

type RespuestaLogin = Sesion | { needsVerification: true; email: string };

export type ItemNuevo = {
  productId: number;
  quantity: number;
  remove?: string[];
  choices?: { group: string; option: string }[];
};

// ---------- Cuentas ----------
export const cuentas = {
  login: (email: string, password: string) =>
    api<Sesion>('POST', '/cuentas/login', { email, password }),
  registrar: (d: {
    name: string;
    email: string;
    phone: string;
    password: string;
    acceptData: boolean;
  }) => api<RespuestaLogin>('POST', '/cuentas/register', d),
  verificar: (email: string, code: string) =>
    api<Sesion>('POST', '/cuentas/verificar', { email, code }),
  reenviar: (email: string) => api('POST', '/cuentas/reenviar', { email }),
  olvide: (email: string) => api('POST', '/cuentas/olvide', { email }),
  restablecer: (email: string, code: string, password: string) =>
    api('POST', '/cuentas/restablecer', { email, code, password }),
  yo: () => api<Usuario>('GET', '/cuentas/me'),
  editarPerfil: (d: Partial<Usuario> & { acceptData?: boolean }) =>
    api<Usuario>('PATCH', '/cuentas/me', d),
  eliminarCuenta: (password: string) => api('DELETE', '/cuentas/me', { password }),
  misPedidos: () => api<Pedido[]>('GET', '/cuentas/me/orders'),
};

// ---------- Público ----------
export const publico = {
  negocio: () => api<Negocio>('GET', '/business'),
  productos: () => api<Producto[]>('GET', '/products'),
  mesas: () => api<MesaPublica[]>('GET', '/tables'),
  jornada: () => api<{ open: boolean; openedAt: number | null }>('GET', '/jornada/status'),
};

// ---------- Pedidos ----------
export const pedidos = {
  crear: (d: {
    customerName: string;
    phone: string;
    type: TipoPedido;
    tableNumber?: number;
    address?: string;
    neighborhood?: string;
    location?: { lat: number; lng: number } | null;
    paymentMethod: MetodoPago;
    note: string;
    items: ItemNuevo[];
  }) => api<{ id: number; total: number; status: Estado }>('POST', '/orders', d),
  novedades: () => api<Novedad[]>('GET', '/orders/news'),
  activos: (q: { status?: Estado; table?: number } = {}) => {
    const p = new URLSearchParams();
    if (q.status) p.set('status', q.status);
    if (q.table) p.set('table', String(q.table));
    const s = p.toString();
    return api<Pedido[]>('GET', `/orders${s ? `?${s}` : ''}`);
  },
  cambiarEstado: (id: number, status: Estado) =>
    api<Pedido>('PATCH', `/orders/${id}/status`, { status }),
  despachar: (
    id: number,
    d: {
      courier: string;
      phone: string;
      collect: 'cliente' | 'domiciliario';
      paymentMethod?: MetodoPago;
      deliveryFee?: number;
    },
  ) => api<Pedido>('POST', `/orders/${id}/dispatch`, d),
  /** Observaciones de un pedido que sigue en cocina: la general y la de cada producto. Solo se manda lo que cambió. */
  observaciones: (id: number, d: { note?: string; items?: { lineId: number; note: string }[] }) =>
    api<Pedido>('PATCH', `/orders/${id}/notes`, d),
  /** Quita productos de un pedido que sigue en cocina; quantity es cuántos se quitan. */
  quitarProductos: (id: number, items: { lineId: number; quantity: number }[]) =>
    api<Pedido>('POST', `/orders/${id}/remove-items`, { items }),
  /** Deja un plato ya enviado con estas adiciones (la lista completa); quantity es a cuántos de esa línea. */
  ponerAdiciones: (id: number, items: { lineId: number; quantity: number; addons: string[] }[]) =>
    api<Pedido>('POST', `/orders/${id}/addons`, { items }),
  servido: (id: number) => api<Pedido>('POST', `/orders/${id}/served`),
  cancelar: (id: number, reason: string) => api<Pedido>('POST', `/orders/${id}/cancel`, { reason }),
  cambiarMesa: (id: number, tableNumber: number) =>
    api<Pedido>('PATCH', `/orders/${id}/table`, { tableNumber }),
  cambiarPago: (id: number, paymentMethod: MetodoPago) =>
    api<Pedido>('PATCH', `/orders/${id}/payment`, { paymentMethod }),
  /** Caja confirma que recibió el pago (recoger y domicilio). */
  confirmarPago: (id: number, paymentMethod: MetodoPago) =>
    api<Pedido>('POST', `/orders/${id}/pay`, { paymentMethod }),
  historial: (q: Record<string, string>) =>
    api<Pedido[]>('GET', `/admin/orders/history?${new URLSearchParams(q).toString()}`),
};

// ---------- Mesas y salón ----------
export const salon = {
  panel: () => api<PanelSalon>('GET', '/salon'),
  atenderLlamado: (id: number) => api('POST', `/calls/${id}/attend`),
  llamar: (tableNumber: number, type: 'mesero' | 'cuenta') =>
    api<{ id: number; already: boolean }>('POST', '/table-calls', { tableNumber, type }),
  /** Cocina toca el timbre: les suena a meseros, cajeros y administrador. */
  tocarTimbre: () => api<Timbre & { already: boolean }>('POST', '/kitchen-calls', {}),
  timbres: () => api<Timbre[]>('GET', '/kitchen-calls'),
  misLlamados: (table: number) =>
    api<{ id: number; type: string }[]>('GET', `/table-calls?table=${table}`),
  cuenta: (n: number) => api<CuentaMesa>('GET', `/tables/${n}/account`),
  pedirEnMesa: (n: number, items: ItemNuevo[], note: string) =>
    api<Pedido>('POST', `/tables/${n}/orders`, { items, note }),
  /** Pasa todo lo abierto de una mesa a otra que esté libre. */
  moverMesa: (de: number, a: number) =>
    api<{ from: number; to: number; moved: number }>('POST', `/tables/${de}/move`, {
      tableNumber: a,
    }),
  /** El personal toma un pedido para llevar o a domicilio. */
  pedirFuera: (d: {
    type: 'recoger' | 'domicilio';
    customerName: string;
    phone: string;
    address?: string;
    neighborhood?: string;
    paymentMethod: MetodoPago;
    note: string;
    items: ItemNuevo[];
  }) => api<Pedido>('POST', '/salon/orders', d),
  editarFuera: (
    id: number,
    d: {
      customerName: string;
      phone: string;
      address?: string;
      neighborhood?: string;
      paymentMethod: MetodoPago;
      note: string;
      items: ItemNuevo[];
    },
  ) => api<Pedido>('PUT', `/salon/orders/${id}`, d),
  facturar: (n: number, paymentMethod: MetodoPago, tip: number, note = '') =>
    api<{
      billed: number;
      subtotal: number;
      inc: number;
      tip: number;
      total: number;
      paymentMethod: MetodoPago;
    }>('POST', `/tables/${n}/bill`, { paymentMethod, tip, note }),
  /** Cobrar antes de servir: la mesa paga, pero sigue abierta y cocina sigue con el pedido. */
  prepagarMesa: (n: number, paymentMethod: MetodoPago, note = '') =>
    api<{
      billed: number;
      subtotal: number;
      inc: number;
      tip: number;
      total: number;
      paymentMethod: MetodoPago;
    }>('POST', `/tables/${n}/prepay`, { paymentMethod, note }),
  reservas: (date?: string) => api<Reserva[]>('GET', `/reservations${date ? `?date=${date}` : ''}`),
  crearReserva: (d: Partial<Reserva>) => api<Reserva>('POST', '/reservations', d),
  editarReserva: (id: number, d: Partial<Reserva>) => api<Reserva>('PUT', `/reservations/${id}`, d),
};

// ---------- Notificaciones del navegador ----------
export const avisosWeb = {
  llave: () => api<{ key: string | null }>('GET', '/push/key'),
  suscribir: (s: PushSubscriptionJSON) => api('POST', '/push/subscribe', s),
  desuscribir: (endpoint: string) => api('POST', '/push/unsubscribe', { endpoint }),
};

// ---------- Jornada (caja) ----------
export const jornada = {
  resumen: () => api<Jornada | { open: false }>('GET', '/jornada/summary'),
  abrir: (openingCash: number, note: string, password: string) =>
    api<Jornada>('POST', '/jornada/open', { openingCash, note, password }),
  cerrar: (password: string) => api<Jornada>('POST', '/jornada/close', { password }),
};

// ---------- Administrador ----------
export const admin = {
  productos: () => api<Producto[]>('GET', '/admin/products'),
  crearProducto: (d: Partial<Producto>) => api<Producto>('POST', '/products', d),
  editarProducto: (id: number, d: Partial<Producto>) => api<Producto>('PUT', `/products/${id}`, d),
  disponible: (id: number, available: boolean) =>
    api<Producto>('PATCH', `/products/${id}`, { available }),
  borrarProducto: (id: number) => api('DELETE', `/products/${id}`),
  subirImagen: (archivo: Blob) => {
    const f = new FormData();
    f.append('image', archivo, 'imagen.jpg');
    return api<{ imageUrl: string }>('POST', '/admin/uploads', f);
  },

  mesas: () => api<Mesa[]>('GET', '/admin/tables'),
  crearMesa: (d: Partial<Mesa>) => api<Mesa>('POST', '/admin/tables', d),
  editarMesa: (id: number, d: Partial<Mesa>) => api<Mesa>('PUT', `/admin/tables/${id}`, d),
  borrarMesa: (id: number) => api('DELETE', `/admin/tables/${id}`),

  personal: () => api<Usuario[]>('GET', '/admin/staff'),
  crearPersonal: (d: { name: string; email: string; password: string; role: Rol }) =>
    api<Usuario>('POST', '/admin/staff', d),
  activarPersonal: (id: number, active: boolean) =>
    api<Usuario>('PATCH', `/admin/staff/${id}`, { active }),
  editarPersonal: (id: number, d: { name?: string; password?: string; role?: Rol }) =>
    api<Usuario>('PUT', `/admin/staff/${id}`, d),
  borrarPersonal: (id: number) => api('DELETE', `/admin/staff/${id}`),

  buscarRepartidor: (q: string) => api<Repartidor[]>('GET', `/couriers?q=${encodeURIComponent(q)}`),

  negocio: () => api<NegocioAdmin>('GET', '/admin/business'),
  guardarNegocio: (d: Partial<NegocioAdmin>) => api<NegocioAdmin>('PUT', '/admin/business', d),
  alertas: () => api<Alerta[]>('GET', '/admin/alerts'),
  /** Todas las jornadas, la abierta primero. */
  jornadas: () => api<Jornada[]>('GET', '/admin/jornadas?open=1&limit=200'),
  pedidosDeJornada: (id: number) => api<Pedido[]>('GET', `/admin/jornadas/${id}/detail`),
};
