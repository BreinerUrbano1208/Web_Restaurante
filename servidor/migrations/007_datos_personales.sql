-- Migración 007: datos personales del cliente (Ley 1581 de 2012), foto de perfil y autorización de datos.
begin;

alter table usuarios add column if not exists apellidos text;
alter table usuarios add column if not exists tipo_documento text;
alter table usuarios add column if not exists numero_documento text;
alter table usuarios add column if not exists fecha_nacimiento date;
alter table usuarios add column if not exists direccion text;
alter table usuarios add column if not exists barrio text;
alter table usuarios add column if not exists ciudad text;
alter table usuarios add column if not exists foto text;
alter table usuarios add column if not exists acepta_datos boolean not null default false;
alter table usuarios add column if not exists acepta_datos_en timestamptz;

alter table usuarios drop constraint if exists usuarios_tipo_documento_chk;
alter table usuarios add constraint usuarios_tipo_documento_chk
  check (tipo_documento is null or tipo_documento in ('CC','CE','TI','PAS','PPT','NIT'));

commit;
