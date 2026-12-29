import type { Estado, MetodoPago, Rol, TipoPedido } from '../api/types';

export const dinero = (n: number) => `$${Math.round(n || 0).toLocaleString('es-CO')}`;

export const ESTADO: Record<Estado, string> = {
  RECIBIDO: 'Recibido',
  EN_PREPARACION: 'En preparación',
  LISTO: 'Listo',
  EN_CAMINO: 'En camino',
  ENTREGADO: 'Entregado',
  CANCELADO: 'Cancelado',
};

export const TIPO: Record<TipoPedido, string> = {
  recoger: 'Para recoger',
  domicilio: 'Domicilio',
  mesa: 'Mesa',
};

export const PAGO: Record<MetodoPago, string> = {
  EFECTIVO: 'Efectivo',
  TARJETA: 'Tarjeta',
  NEQUI: 'Nequi',
  DAVIPLATA: 'Daviplata',
  BREB: 'Bre-B',
};

export const METODOS: MetodoPago[] = ['EFECTIVO', 'TARJETA', 'NEQUI', 'DAVIPLATA', 'BREB'];

export const ROL: Record<Rol, string> = {
  admin: 'Administrador',
  cocina: 'Cocina',
  cajero: 'Cajero',
  mesero: 'Mesero',
  cliente: 'Cliente',
};

export const hora = (ms: number) =>
  new Date(ms).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true });

export const fecha = (ms: number) =>
  new Date(ms).toLocaleString('es-CO', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

export const diaLargo = (d: Date | number) =>
  new Date(d).toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

export const minutosDesde = (ms: number) => Math.max(0, Math.round((Date.now() - ms) / 60000));

export const hace = (min: number) =>
  min < 1
    ? 'ahora'
    : min < 60
      ? `hace ${min} min`
      : `hace ${Math.floor(min / 60)} h ${min % 60} min`;

export const dondeEs = (p: { type: TipoPedido; tableNumber: number | null }) =>
  p.type === 'mesa' ? `Mesa ${p.tableNumber}` : TIPO[p.type];

/** Número de pedido con 5 cifras, igual en todas las pantallas: 29 → "#00029". */
export const numPedido = (id: number | string) => `#${String(id).padStart(5, '0')}`;

export const hoyISO = () => {
  const d = new Date();
  const z = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
};

/** "16:00" -> "4:00 p. m."; "12:00" -> "12:00 m." */
export const hora12 = (h: string) => {
  const [a, b] = h.split(':').map(Number);
  if (a === 12 && b === 0) return '12:00 m.';
  return `${a % 12 || 12}:${String(b).padStart(2, '0')} ${a < 12 ? 'a. m.' : 'p. m.'}`;
};
