-- Migración 002: mesas registradas y método de pago. Se puede ejecutar más de una vez.
begin;

create table if not exists mesas (
  id serial primary key,
  numero int not null unique check (numero between 1 and 200),
  capacidad int not null default 4 check (capacidad between 1 and 50),
  activa boolean not null default true,
  creado_en timestamptz not null default now()
);

-- Las mesas que ya aparecen en pedidos pasan a estar registradas.
insert into mesas (numero)
  select distinct numero_mesa from pedidos where numero_mesa between 1 and 200
  on conflict (numero) do nothing;

-- Si no hay ninguna mesa, se crean 10 para que el sistema funcione desde el principio.
insert into mesas (numero)
  select g from generate_series(1, 10) g
  where not exists (select 1 from mesas)
  on conflict (numero) do nothing;

alter table pedidos add column if not exists metodo_pago text not null default 'EFECTIVO';
alter table pedidos drop constraint if exists pedidos_metodo_pago_chk;
alter table pedidos add constraint pedidos_metodo_pago_chk
  check (metodo_pago in ('EFECTIVO', 'TARJETA', 'NEQUI', 'DAVIPLATA'));

create index if not exists pedidos_mesa_estado_idx on pedidos (numero_mesa, estado);

alter table mesas enable row level security;

commit;
