-- Migración 008: correo verificado, códigos de verificación/recuperación y eliminación de cuenta (Ley 1581).
begin;

alter table usuarios add column if not exists correo_verificado boolean not null default false;
alter table usuarios add column if not exists eliminado_en timestamptz;
-- Las cuentas que ya existen se consideran verificadas (así nadie queda sin poder entrar).
update usuarios set correo_verificado = true;

create table if not exists codigos_correo (
  id          serial primary key,
  usuario_id  integer not null references usuarios(id) on delete cascade,
  proposito   text not null check (proposito in ('verificar', 'recuperar')),
  codigo_hash text not null,
  intentos    integer not null default 0,
  expira_en   timestamptz not null,
  creado_en   timestamptz not null default now()
);
create index if not exists codigos_correo_idx on codigos_correo (usuario_id, proposito, id desc);
alter table codigos_correo enable row level security;

commit;
