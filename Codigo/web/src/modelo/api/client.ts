// Cliente HTTP del servidor PROPIO de la web (proyecto aparte de la app Android: no comparten nada).
// La dirección sale de VITE_API_URL (archivo .env en tu PC, o la variable en Vercel).
// Sin VITE_API_URL: en tu PC usa el servidor local (http://localhost:3000); ya publicada usa el mismo dominio.
export const API_URL = (
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:3000' : '')
).replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown> | null;
  constructor(status: number, message: string, data: Record<string, unknown> | null = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

let token: string | null = null;
let alVencerSesion: (() => void) | null = null;

export const setToken = (t: string | null) => {
  token = t;
};

export const onSesionVencida = (fn: () => void) => {
  alVencerSesion = fn;
};

type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export async function api<T = unknown>(metodo: Metodo, ruta: string, cuerpo?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;

  if (cuerpo instanceof FormData) body = cuerpo;
  else if (cuerpo !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(cuerpo);
  }

  let res: Response;

  try {
    res = await fetch(`${API_URL}/api${ruta}`, { method: metodo, headers, body });
  } catch {
    // Render (plan gratis) se duerme: la primera petición puede tardar o fallar.
    throw new ApiError(
      0,
      'No se pudo conectar con el servidor. Si estaba dormido, espera unos segundos e intenta de nuevo.',
    );
  }

  if (res.status === 204) return undefined as T;
  let datos: Record<string, unknown> | null = null;

  try {
    datos = await res.json();
  } catch {
    /* respuesta sin JSON */
  }

  if (!res.ok) {
    const mensaje = typeof datos?.error === 'string' ? datos.error : `Error ${res.status}`;
    if (res.status === 401 && mensaje.startsWith('Sesión no válida')) alVencerSesion?.();
    throw new ApiError(res.status, mensaje, datos);
  }

  return datos as T;
}

export const mensajeDe = (e: unknown) =>
  e instanceof Error ? e.message : 'Ocurrió un error inesperado.';
