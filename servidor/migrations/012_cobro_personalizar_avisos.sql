-- Migración 012: cobro confirmado por caja, quién atendió el pedido, productos personalizables,
-- ubicación del domicilio en el mapa y notificaciones web (push del navegador).
begin;

-- ---------- Cobro confirmado por el cajero ----------
-- Un pedido para recoger o a domicilio no se puede marcar ENTREGADO hasta que caja confirme el pago.
alter table pedidos add column if not exists pagado boolean not null default false;
alter table pedidos add column if not exists pagado_en timestamptz;
-- Los pedidos que ya estaban entregados se dan por pagados.
update pedidos set pagado = true, pagado_en = coalesce(pagado_en, actualizado_en) where estado = 'ENTREGADO' and not pagado;

-- ---------- Quién tomó, atendió y cobró ----------
-- Se guarda el nombre (no solo el id) para que el historial no cambie si después se borra la cuenta.
alter table pedidos add column if not exists tomado_por_nombre text;   -- mesero/cajero que cargó el pedido
alter table pedidos add column if not exists tomado_por_rol text;
alter table pedidos add column if not exists mesero_nombre text;       -- mesero asignado a la mesa
alter table pedidos add column if not exists cobrado_por_nombre text;  -- quien confirmó el pago
alter table pedidos add column if not exists cobrado_por_rol text;

-- ---------- Ubicación del domicilio (opcional, marcada en el mapa) ----------
alter table pedidos add column if not exists lat double precision;
alter table pedidos add column if not exists lng double precision;

-- ---------- Productos personalizables ----------
-- opciones = { "removable": [..] | null, "groups": [{ "name", "min", "max", "options": [{ "name", "price" }] }] }
alter table productos add column if not exists opciones jsonb;
-- Lo que el cliente quitó o eligió en cada línea: { "remove": [..], "choices": [{ "group", "option", "price" }] }
alter table detalle_pedido add column if not exists personalizacion jsonb;

-- Sabores de las alas (BBQ, miel mostaza o mixtas): obligatorio elegir uno.
update productos
   set opciones = '{"removable": null, "groups": [{"name": "Sabor", "min": 1, "max": 1, "options": [
     {"name": "BBQ", "price": 0}, {"name": "Miel mostaza", "price": 0}, {"name": "Mixtas (BBQ y miel mostaza)", "price": 0}]}]}'::jsonb
 where opciones is null and lower(categoria) like 'alas%';

-- ---------- Notificaciones web ----------
create table if not exists suscripciones_web (
  endpoint    text primary key,
  p256dh      text not null,
  auth        text not null,
  usuario_id  integer not null references usuarios(id) on delete cascade,
  rol         text not null,
  creado_en   timestamptz not null default now()
);
create index if not exists suscripciones_web_usuario_idx on suscripciones_web (usuario_id);
create index if not exists suscripciones_web_rol_idx on suscripciones_web (rol);
alter table suscripciones_web enable row level security;

commit;
