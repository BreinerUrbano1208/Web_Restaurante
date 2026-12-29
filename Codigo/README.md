# Web_Restaurante

Restaurante en la web: **proyecto independiente**, con su propio servidor y su propia base de datos.
No comparte nada con la app Android anterior (ni servidor, ni base de datos, ni usuarios).

```
Web_Restaurante/
├── Codigo/
│   ├── web/              Página web (React + Vite + TypeScript)
│   │   └── src/
│   │       ├── modelo/       api (conexión y tipos) · reglas (cálculos del menú, pedidos, mesas y caja)
│   │       ├── vista/        paginas (una por pantalla) · componentes · estilos
│   │       └── controlador/  estado (sesión, carrito, negocio) · hooks · navegador
│   └── referencias/      Material de diseño
└── servidor/             API (Node + Express + PostgreSQL)
    ├── server.js         Arranque
    ├── rutas/            Qué dirección atiende cada controlador y quién puede usarla
    ├── controladores/    Reciben la petición, la revisan y responden
    ├── modelos/          Datos: pedidos, productos, mesas, usuarios, jornadas…
    ├── middlewares/      Permisos por rol, límite de intentos y recepción de imágenes
    ├── servicios/        Correo, notificaciones e imágenes
    ├── utilidades/       Validaciones y respuestas comunes
    ├── config/           Base de datos y roles
    └── migrations/       000 crea las tablas base · 001–010 el resto · 011 carga el menú inicial (85 productos)
```

En el servidor, la vista es la respuesta en JSON; las pantallas están en `web/src/vista`.

## Qué hace la web (por rol)

| Rol | Pantallas |
|---|---|
| Sin sesión | Inicio con vitrinas, menú con filtros, carrito, crear cuenta / entrar |
| Cliente | Lo anterior + pagar (recoger, domicilio o en la mesa), mis pedidos en vivo, llamar al mesero, perfil |
| Cocina | Tablero Nuevos → Preparando → Listos (se actualiza solo y suena con pedidos nuevos) |
| Mesero | Mi salón (llamados, platos para servir, mesas), cuenta de la mesa, reservas |
| Cajero | Pedidos activos, salón, caja (abrir/cerrar jornada), reservas |
| Admin | Todo lo anterior + productos con foto, mesas, personal, repartidores, historial y cierres, datos del negocio |

## 1. Base de datos nueva (Supabase, gratis)

1. Crea un proyecto nuevo en https://supabase.com.
2. Copia el enlace en **Connect → Session pooler** (es tu `DATABASE_URL`).
3. Crea las tablas y el menú: en `servidor`, con tu `.env` lleno, ejecuta `npm install` y luego `npm run migrate`.
   (Alternativa sin comandos: pega en **SQL Editor** cada archivo de `servidor/migrations`, en orden de 000 a 011.)

## 2. Servidor

Variables (ver `servidor/.env.example`): `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`,
`STAFF_PASSWORD`, `CAJERO_PASSWORD`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `TZ_LOCAL`.
Opcionales: `BREVO_API_KEY` y `MAIL_FROM` (correos de verificación). `FIREBASE_SERVICE_ACCOUNT` no se usa en la web.

- En tu PC: `cd servidor` → `copy .env.example .env` (y llénalo) → `npm install` → `npm start` (puerto 3000).
- En Render: Root Directory `servidor`, Build `npm install`, Start `npm start`, y las mismas variables.

## 3. Web

- En tu PC: `cd Codigo/web` → `npm install` → `npm run dev`. Sin `.env` usa el servidor local `http://localhost:3000`.
- En Vercel: Root Directory `Codigo/web`, Framework **Vite**, y la variable `VITE_API_URL=https://tu-servidor.onrender.com`
  (sin `/api` al final). `vercel.json` y `public/_redirects` ya están listos.

## Seguridad

- Las claves solo van en `.env` (que nunca se sube) y en las variables de Render/Vercel.
- `cors()` acepta cualquier origen. Cuando tengas el dominio de la web, limítalo en `servidor/server.js`:
  `app.use(cors({ origin: ['https://tu-web.vercel.app'] }))`.
