-- Migración 004: cuentas de clientes (para pedir hay que iniciar sesión).
begin;

create table if not exists usuarios (
  id serial primary key,
  nombre text not null,
  correo text not null,
  celular text not null default '',
  password_hash text not null,
  creado_en timestamptz not null default now()
);
create unique index if not exists usuarios_correo_uq on usuarios (lower(correo));
alter table usuarios enable row level security;

alter table pedidos add column if not exists usuario_id int references usuarios (id);
create index if not exists pedidos_usuario_idx on pedidos (usuario_id);

commit;
