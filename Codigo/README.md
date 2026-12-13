# Web_Restaurante

Versión web de la app del restaurante. Usa **el mismo servidor y la misma base de datos** que la app Android:
lo que se pide en la web aparece en la app y al revés.

```
Web_Restaurante/
├── servidor/   Copia de Server_App_Restaurant (Node + Express + Supabase). Igual al de Render,
│               más un cambio opcional: si existe ../web/dist, también entrega la página web.
└── web/        Página web nueva (React + Vite + TypeScript). Reemplaza las pantallas de Compose.
```

## Qué hace la web (por rol)

| Rol | Pantallas |
|---|---|
| Sin sesión | Ver el menú, armar el carrito, crear cuenta / entrar |
| Cliente | Menú, carrito (recoger, domicilio o en la mesa), mis pedidos en vivo, llamar al mesero / pedir la cuenta, perfil, eliminar cuenta |
| Cocina | Tablero Nuevos → Preparando → Listos (se actualiza solo y suena con pedidos nuevos) |
| Mesero | Mi salón (llamados, platos para servir, mesas), cuenta de la mesa, reservas |
| Cajero | Pedidos activos (preparar, entregar, salir domicilio con repartidor, cancelar, método de pago), salón, caja (abrir/cerrar jornada), reservas |
| Admin | Todo lo anterior + avisos, productos con foto, mesas, personal, repartidores, historial y cierres, datos del negocio |

Las notificaciones push de Android se reemplazan en la web por **actualización automática cada pocos segundos**.

## Correr en tu PC

```powershell
cd web
npm install
npm run dev
```

Abre http://localhost:5173. Por defecto usa el servidor de Render (`https://server-app-restaurant.onrender.com`).
Para usar otro servidor, copia `web/.env.example` a `web/.env` y cambia `VITE_API_URL`.

Para correr también el servidor localmente:

```powershell
cd servidor
copy .env.example .env   # y pon tus datos reales de Supabase
npm install
npm start
```

y en `web/.env`: `VITE_API_URL=http://localhost:3000`.

## Publicar

**Opción A — Web aparte (recomendada, gratis):** sube la carpeta `web` a Vercel o Netlify.
- Build: `npm run build` · Carpeta de salida: `dist`
- Variable: `VITE_API_URL=https://server-app-restaurant.onrender.com`
- `vercel.json` y `public/_redirects` ya están listos para que las rutas funcionen al recargar.

**Opción B — Todo en Render:** sube `Web_Restaurante` completo como repositorio y en Render usa
- Build: `cd web && npm install && npm run build && cd ../servidor && npm install`
- Start: `cd servidor && npm start`

El servidor detecta `web/dist` y entrega la página en `/` y la API en `/api/...` (el chequeo de salud queda en `/api/health`).

## Seguridad antes de publicar

- En `servidor/server.js`, `cors()` acepta cualquier origen. Cuando tengas el dominio de la web, limítalo:
  `app.use(cors({ origin: ['https://tu-web.vercel.app'] }))`.
- La sesión se guarda en `localStorage` del navegador (como SessionStore en Android).
