# Página web

React + Vite + TypeScript, organizada en modelo, vista y controlador.

| Carpeta de `src` | Qué contiene |
|---|---|
| `modelo/api` | Conexión con el servidor, sus direcciones y los tipos de datos |
| `modelo/reglas` | Cálculos sin pantalla: precios, adiciones, mesas, caja, formatos |
| `vista/paginas` | Una pantalla por archivo: `cliente`, `personal` y `admin` |
| `vista/componentes` | Piezas que usan varias pantallas: `comunes`, `pedidos`, `mesas` y `tienda` |
| `vista/estilos` | CSS. El orden en que se cargan está en `main.tsx` |
| `controlador/estado` | Sesión, carrito, tienda y datos del negocio |
| `controlador/hooks` | Carga de datos, acciones y borrador de la mesa |
| `controlador/navegador` | Botón atrás, teclado del celular, desplazamiento y notificaciones |

`App.tsx` tiene las rutas y los permisos por rol.

## Comandos

- `npm run dev`: web en tu PC.
- `npm run build`: revisa los tipos y compila en `dist`.
- `npm run lint`: revisa el código.
