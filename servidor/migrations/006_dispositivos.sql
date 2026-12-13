-- Migración 006: dispositivos para notificaciones push (Firebase).
begin;

create table if not exists dispositivos (
  token       text primary key,
  usuario_id  integer not null references usuarios(id) on delete cascade,
  rol         text not null,
  actualizado_en timestamptz not null default now()
);
create index if not exists dispositivos_usuario_idx on dispositivos (usuario_id);
create index if not exists dispositivos_rol_idx on dispositivos (rol);

commit;
