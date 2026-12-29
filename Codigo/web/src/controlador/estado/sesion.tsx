import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { onSesionVencida, setToken } from '../../modelo/api/client';
import type { Rol, Sesion, Usuario } from '../../modelo/api/types';

// Igual que SessionStore.kt: la sesión se guarda en el navegador.
const CLAVE = 'restapp.sesion';

function leer(): Sesion | null {
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE) || 'null') as Sesion | null;
    if (!s?.token) return null;
    // Si el token ya venció, no se usa.
    const pl = JSON.parse(atob(s.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (pl.exp && pl.exp * 1000 < Date.now()) return null;
    return s;
  } catch {
    return null;
  }
}

interface Ctx {
  sesion: Sesion | null;
  rol: Rol | null;
  entrar: (s: Sesion) => void;
  salir: () => void;
  actualizarUsuario: (u: Usuario) => void;
}

const SesionCtx = createContext<Ctx | null>(null);

const inicial = leer();
setToken(inicial?.token ?? null);

export function SesionProvider({ children }: { children: ReactNode }) {
  const [sesion, setSesion] = useState<Sesion | null>(inicial);

  const guardar = useCallback((s: Sesion | null) => {
    setToken(s?.token ?? null);

    if (s) localStorage.setItem(CLAVE, JSON.stringify(s));
    else localStorage.removeItem(CLAVE);

    setSesion(s);
  }, []);

  const salir = useCallback(() => guardar(null), [guardar]);

  useEffect(() => {
    onSesionVencida(salir);
  }, [salir]);

  const valor = useMemo<Ctx>(
    () => ({
      sesion,
      rol: sesion?.role ?? null,
      entrar: guardar,
      salir,
      actualizarUsuario: (u) => sesion && guardar({ ...sesion, user: u }),
    }),
    [sesion, guardar, salir],
  );

  return <SesionCtx.Provider value={valor}>{children}</SesionCtx.Provider>;
}

export function useSesion() {
  const c = useContext(SesionCtx);
  if (!c) throw new Error('useSesion fuera de SesionProvider');
  return c;
}

// Pantalla de inicio según el rol (como AppRoot.kt).
export const inicioDe = (rol: Rol | null) =>
  (
    ({
      cliente: '/menu',
      cocina: '/cocina',
      mesero: '/salon',
      cajero: '/pedidos',
      admin: '/admin',
    }) as const
  )[rol ?? 'cliente'] ?? '/menu';
