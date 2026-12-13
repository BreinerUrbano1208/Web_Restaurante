-- Migración 005: roles en las cuentas (cliente, cajero, cocina, admin) y cuentas desactivables.
begin;

alter table usuarios add column if not exists rol text not null default 'cliente';
alter table usuarios add column if not exists activo boolean not null default true;

alter table usuarios drop constraint if exists usuarios_rol_chk;
alter table usuarios add constraint usuarios_rol_chk check (rol in ('cliente', 'cajero', 'cocina', 'admin'));

commit;
