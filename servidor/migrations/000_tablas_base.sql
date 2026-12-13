-- Migración 000: tablas base para una base de datos NUEVA (vacía).
-- Crea productos, pedidos y detalle_pedido con lo mínimo; las migraciones 001 a 010 les agregan el resto.
-- Si las tablas ya existen, no cambia nada.
begin;

create table if not exists productos (
  id serial primary key,
  titulo text not null,
  descripcion text not null default '',
  categoria text not null default 'General',
  precio numeric(12, 2) not null check (precio >= 0),
  imagen_url text,
  disponible boolean not null default true,
  creado_en timestamptz not null default now()
);

create table if not exists pedidos (
  id serial primary key,
  nombre_cliente text not null default '',
  total numeric(12, 2) not null default 0,
  estado text not null default 'RECIBIDO',
  creado_en timestamptz not null default now()
);

create table if not exists detalle_pedido (
  id serial primary key,
  pedido_id int not null references pedidos (id) on delete cascade,
  producto_id int references productos (id) on delete set null,
  cantidad int not null check (cantidad > 0),
  precio_unitario numeric(12, 2) not null
);

commit;
