-- Migración 009: repartidores y salida de domicilios (estado EN_CAMINO).
-- Se puede ejecutar más de una vez sin problema.
begin;

create table if not exists repartidores (
  id serial primary key,
  codigo text not null,
  nombre text not null,
  telefono text not null,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);
create unique index if not exists repartidores_codigo_uq on repartidores (upper(codigo));
alter table repartidores enable row level security;

-- Datos del repartidor que quedan guardados en el pedido (aunque luego se edite o borre el repartidor).
alter table pedidos add column if not exists repartidor_id int references repartidores (id) on delete set null;
alter table pedidos add column if not exists repartidor_codigo text;
alter table pedidos add column if not exists repartidor_nombre text;
alter table pedidos add column if not exists repartidor_telefono text;
alter table pedidos add column if not exists salida_en timestamptz;

-- Nuevo estado: EN_CAMINO (solo para domicilios).
alter table pedidos drop constraint if exists pedidos_estado_chk;
alter table pedidos add constraint pedidos_estado_chk
  check (estado in ('RECIBIDO', 'EN_PREPARACION', 'LISTO', 'EN_CAMINO', 'ENTREGADO', 'CANCELADO'));

commit;
