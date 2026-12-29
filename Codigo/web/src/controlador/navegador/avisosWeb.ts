import { avisosWeb } from '../../modelo/api/endpoints';

// Notificaciones del navegador (web push). Funcionan aunque la pestaña esté cerrada,
// mientras el navegador esté abierto o en segundo plano (Chrome, Edge, Firefox, Android; iPhone solo si se instala la web).

export type EstadoAvisos = 'no-soporta' | 'apagado' | 'pedir' | 'activo' | 'bloqueado';

export const soporta = () =>
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window &&
  window.isSecureContext;

let llave: Promise<string | null> | null = null;

const llavePublica = () =>
  (llave ??= avisosWeb
    .llave()
    .then((r) => r.key)
    .catch(() => null));

const aBytes = (b64: string) => {
  const s = atob(
    (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'),
  );
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

const registro = () => navigator.serviceWorker.register('/sw.js');

export async function estadoAvisos(): Promise<EstadoAvisos> {
  if (!soporta()) return 'no-soporta';
  if (!(await llavePublica())) return 'apagado';
  if (Notification.permission === 'denied') return 'bloqueado';
  if (Notification.permission === 'default') return 'pedir';
  return 'activo';
}

/** Pide permiso (si hace falta), suscribe este navegador y se lo cuenta al servidor para la cuenta actual. */
export async function activarAvisos(): Promise<EstadoAvisos> {
  if (!soporta()) return 'no-soporta';
  const key = await llavePublica();
  if (!key) return 'apagado';

  const permiso =
    Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permiso !== 'granted') return permiso === 'denied' ? 'bloqueado' : 'pedir';
  const reg = await registro();
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();

  if (!sub)
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: aBytes(key),
    });

  await avisosWeb.suscribir(sub.toJSON());
  return 'activo';
}

/** Al salir de la cuenta: este navegador deja de recibir los avisos de esa cuenta. */
export async function desactivarAvisos() {
  if (!soporta()) return;
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  const sub = await reg?.pushManager.getSubscription();
  if (sub) await avisosWeb.desuscribir(sub.endpoint).catch(() => {});
}
