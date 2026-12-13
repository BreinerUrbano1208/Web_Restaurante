# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Clientes** (en el celular): personas que piden comida rápida para recoger, a domicilio o desde su mesa estando en el local. Quieren ver el menú, armar el pedido rápido y saber en qué va.
- **Personal** (tablet o PC, mismo nivel de cuidado que el cliente):
  - **Cocina**: ve los pedidos entrantes y los avanza (Recibido → En preparación → Listo).
  - **Mesero**: atiende llamados de mesa, sirve platos listos, carga pedidos a mesas, maneja reservas.
  - **Cajero**: entrega pedidos, despacha domicilios con repartidor, cancela, factura mesas, abre y cierra la jornada.
  - **Administrador**: todo lo anterior más productos, mesas, personal, repartidores, historial y datos del negocio.

## Product Purpose

Versión web de la app Android del restaurante. Comparte el mismo servidor (Node/Express en Render) y la misma base de datos (Supabase), así que un pedido hecho en la web aparece en la app y viceversa. Éxito: el cliente pide sin fricción desde el celular y el personal maneja el turno completo desde el navegador.

## Positioning

Es el sistema propio de un solo restaurante de barrio, no un marketplace: el menú, las mesas, la cocina y la caja son de **Chimba e' Parche**. Debe sentirse como el local, no como una plataforma genérica de domicilios.

## Operating Context

- Cliente: celular, a menudo con hambre y apuro; a veces sentado en una mesa del local (pide y llama al mesero desde la web).
- Personal: tablet o PC en cocina y caja durante el turno; la información se refresca sola cada pocos segundos (no hay push en web).
- El servidor gratuito de Render se duerme: la primera carga puede tardar.
- Jornada: si está cerrada, los clientes no pueden pedir.

## Capabilities and Constraints

- Tipos de pedido: recoger, domicilio, mesa. Estados: Recibido, En preparación, Listo, En camino (solo domicilio), Entregado, Cancelado.
- Medios de pago: Efectivo, Tarjeta, Nequi, Daviplata, Bre-B (solo se registran, no se cobran en línea).
- Propina voluntaria máx. 10 %; impuesto al consumo opcional.
- Celulares colombianos (10 dígitos, empiezan por 3). Ley 1581 de 2012 (autorización de datos).
- Stack: React + Vite + TypeScript, CSS propio, React Router. Sin librería de UI.
- Categorías reales del menú: A la plancha, Adiciones, Alas, Bebidas, Hamburguesas, Otros flows, Perros calientes, Salchipapas, entre otras.

## Brand Commitments

- Nombre: **Chimba e' Parche**. Tipo: comida rápida colombiana.
- Idioma: español de Colombia, tono cercano y parcero (el nombre ya lo es).
- No hay logo, colores ni fotos de platos todavía: la identidad debe funcionar sin fotografía.
- Referencia estudiada: rappi.com.co (ver `referencias/rappi.com.co.md`), pero el usuario pidió algo más único que Rappi, con animaciones, color e interacciones.

## Evidence on Hand

- Productos, mesas y configuración reales en Supabase.
- Sin fotos de productos (imageUrl vacío). Sin testimonios, sin logo. No inventar reseñas ni cifras.

## Product Principles

1. Pedir debe tomar segundos: menú → carrito → pedido, sin pasos de más.
2. El estado del pedido siempre visible y en vivo, para el cliente y para el personal.
3. El personal trabaja con prisa: lo urgente (nuevo, demorado, llamado) salta a la vista.
4. La personalidad del parche vive en la marca y los momentos clave, nunca a costa de la rapidez.
