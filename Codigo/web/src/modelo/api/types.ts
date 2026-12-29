// Tipos de las respuestas del servidor (mismos campos que los DTO de la app Android).
export type Rol = 'admin' | 'cocina' | 'cajero' | 'mesero' | 'cliente';

export type Estado =
  'RECIBIDO' | 'EN_PREPARACION' | 'LISTO' | 'EN_CAMINO' | 'ENTREGADO' | 'CANCELADO';

export type TipoPedido = 'recoger' | 'domicilio' | 'mesa';
export type MetodoPago = 'EFECTIVO' | 'TARJETA' | 'NEQUI' | 'DAVIPLATA' | 'BREB';

export interface OpcionGrupo {
  name: string;
  price: number;
}

/** Grupo de opciones de un producto: min 1 y max 1 = elegir uno obligatorio (ej. sabor de las alas). */
export interface GrupoOpciones {
  name: string;
  min: number;
  max: number;
  options: OpcionGrupo[];
}

/** removable: lo que se puede quitar (null = se toma de la descripción). */
export interface OpcionesProducto {
  removable: string[] | null;
  groups: GrupoOpciones[];
}

export interface Producto {
  id: number;
  title: string;
  description: string | null;
  category: string;
  price: number;
  imageUrl: string | null;
  available: boolean;
  options?: OpcionesProducto | null;
}

export interface Eleccion {
  group: string;
  option: string;
  price: number;
}

/** Lo que el cliente quitó o eligió en un producto. */
export interface Personalizacion {
  remove: string[];
  choices: Eleccion[];
  note?: string;
}

export interface Usuario {
  id: number;
  name: string;
  lastName: string | null;
  email: string;
  phone: string;
  role: Rol;
  docType: string | null;
  docNumber: string | null;
  birthDate: string | null;
  address: string | null;
  neighborhood: string | null;
  city: string | null;
  photo: string | null;
  acceptedData: boolean;
  active?: boolean;
}

export interface Sesion {
  token: string;
  role: Rol;
  user: Usuario | null;
}

export interface ItemPedido {
  lineId?: number;
  productId: number;
  name: string;
  price: number;
  quantity: number;
  category?: string | null;
  custom?: Personalizacion | null;
}

export interface Persona {
  name: string;
  role: Rol;
}

export interface Repartidor {
  id: number;
  code: string;
  name: string;
  phone: string;
  active: boolean;
}

export interface Pedido {
  id: number;
  customerName: string;
  phone: string;
  type: TipoPedido;
  address: string | null;
  neighborhood: string | null;
  tableNumber: number | null;
  note: string | null;
  paymentMethod: MetodoPago;
  status: Estado;
  total: number;
  cancelReason: string | null;
  courier: { code: string; name: string; phone: string; departedAt: number | null } | null;
  servedAt: number | null;
  /** Cuándo pasó a la plancha (EN_PREPARACION). */
  prepStartedAt?: number | null;
  tip: number;
  inc: number;
  /** Lo que el cliente pagó por el domicilio junto con el pedido: entra a la caja, pero no es venta. */
  deliveryFee?: number;
  /** Caja ya confirmó el pago. */
  paid: boolean;
  paidAt: number | null;
  paidBy: Persona | null;
  /** Mesero o cajero que cargó el pedido. */
  takenBy: Persona | null;
  /** Mesero asignado a la mesa. */
  waiter: string | null;
  location: { lat: number; lng: number } | null;
  createdAt: number;
  updatedAt: number;
  items: ItemPedido[];
}

/** Resumen de un pedido para los sonidos: activos y cancelados hace poco. */
/** Timbre de cocina: llama al mesero. at = milisegundos (Date.now del servidor). */
export interface Timbre {
  id: number;
  at: number;
  by: string;
  reason: string | null;
}

export interface Novedad {
  id: number;
  type: TipoPedido;
  status: Estado;
  takenByRole: string | null;
}

export interface Negocio {
  name: string;
  city: string;
  whatsapp: string;
  address: string;
  /** Punto del local marcado en el mapa (null si no se ha marcado). */
  location: { lat: number; lng: number } | null;
  /** Texto corto del horario de hoy («Hoy de 4:00 p. m. a 10:00 p. m.»). */
  hours: string;
  /** La jornada está abierta (lo que ve el personal). */
  open: boolean;
  /** Además está dentro del horario: los clientes pueden pedir en línea. */
  online: boolean;
  incEnabled: boolean;
  incRate: number;
  tipEnabled: boolean;
  tipRate: number;
  paymentMethods: MetodoPago[];
  orderTypes: { recoger: boolean; domicilio: boolean };
  delivery: { fee: number; minimum: number; minutes: number };
  /** Horario de la semana (0 = domingo); null si el local no usa horario. */
  schedule: DiaHorario[] | null;
}

export interface DiaHorario {
  activo: boolean;
  abre: string;
  cierra: string;
}

export interface NegocioAdmin {
  info: {
    name: string;
    city: string;
    whatsapp: string;
    address: string;
    location: { lat: number; lng: number } | null;
  };
  taxes: { incEnabled: boolean; incRate: number };
  paymentMethods: MetodoPago[];
  /** dias: 0 = domingo … 6 = sábado. */
  schedule: { usar: boolean; dias: DiaHorario[] };
  orderTypes: { recoger: boolean; domicilio: boolean };
  delivery: { fee: number; minimum: number; minutes: number };
}

export interface MesaPublica {
  id: number;
  number: number;
  capacity: number;
  zone: string | null;
  type: string;
  waiterName: string | null;
  occupied: boolean;
  mine: boolean;
}

export interface Mesa {
  id: number;
  number: number;
  capacity: number;
  active: boolean;
  occupied: boolean;
  activeOrders: number;
  orderIds: number[];
  zone: string | null;
  type: string;
  waiterId: number | null;
  waiterName: string | null;
  joinable: boolean;
  acceptsReservations: boolean;
  suggestTip: boolean;
}

export interface CuentaMesa {
  number: number;
  orders: Pedido[];
  total: number;
  subtotal: number;
  inc: number;
  /** Lo que ya se cobró antes de servir (no entra en total ni subtotal). */
  paidTotal?: number;
  suggestedTip: number;
  tipRate: number;
  zone: string | null;
  capacity: number | null;
  waiter: string | null;
  openedAt: number | null;
}

export interface ItemSalon {
  name: string;
  quantity: number;
  imageUrl: string | null;
}

export interface PanelSalon {
  calls: {
    id: number;
    table: number;
    type: 'mesero' | 'cuenta';
    zone: string | null;
    minutes: number;
    total: number | null;
  }[];
  toServe: {
    orderId: number;
    added?: boolean;
    table: number;
    zone: string | null;
    minutes: number;
    items: ItemSalon[];
  }[];
  coming: {
    orderId: number;
    added?: boolean;
    table: number;
    zone: string | null;
    status: Estado;
    minutes: number;
    items: ItemSalon[];
  }[];
  tables: { number: number; zone: string | null; capacity: number; occupied: boolean }[];
  pickupAndDelivery: number;
}

export interface Jornada {
  id: number;
  open: boolean;
  openedAt: number;
  closedAt: number | null;
  openedBy: string;
  openedByName: string | null;
  openingCash: number;
  note: string | null;
  closedBy: string | null;
  closedByName: string | null;
  total: number;
  orders: number;
  cancelled: number;
  active: number;
  averageTicket: number;
  /** Lo cobrado aparte de las ventas (total): propinas, impuesto y domicilios pagados por transferencia. */
  tips?: number;
  inc?: number;
  deliveryFees?: number;
  byMethod: {
    method: MetodoPago;
    orders: number;
    total: number;
    tips?: number;
    inc?: number;
    deliveryFees?: number;
  }[];
}

export interface Alerta {
  id: string;
  kind: 'urgent' | 'info';
  category: string;
  title: string;
  detail: string;
  minutes: number;
  orderId?: number;
}

export interface Reserva {
  id: number;
  name: string;
  phone: string;
  people: number;
  date: string;
  time: string;
  tables: number[] | null;
  status: 'SIN_CONFIRMAR' | 'CONFIRMADA' | 'CANCELADA';
  note: string | null;
}
