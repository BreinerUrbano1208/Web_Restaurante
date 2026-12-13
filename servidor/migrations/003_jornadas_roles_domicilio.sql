-- Migración 003: jornadas (apertura/cierre), estados Listo/Entregado y pedidos a domicilio.
begin;

create table if not exists jornadas (
  id serial primary key,
  abierta_en timestamptz not null default now(),
  abierta_por text not null default 'admin',
  cerrada_en timestamptz,
  cerrada_por text,
  resumen jsonb
);
-- Solo puede haber una jornada abierta a la vez.
create unique index if not exists jornadas_una_abierta on jornadas ((true)) where cerrada_en is null;
alter table jornadas enable row level security;

alter table pedidos add column if not exists jornada_id int references jornadas (id);
alter table pedidos add column if not exists direccion text;
alter table pedidos add column if not exists barrio text;
create index if not exists pedidos_jornada_idx on pedidos (jornada_id);

-- Estados: FINALIZADO pasa a ENTREGADO; aparece LISTO.
-- Quita TODAS las restricciones antiguas de estado, tipo y mesa (sin importar cómo se llamen).
do $$
declare r record;
begin
  for r in
    select c.conname from pg_constraint c
    where c.conrelid = 'pedidos'::regclass and c.contype = 'c'
      and (pg_get_constraintdef(c.oid) ilike '%estado%'
        or pg_get_constraintdef(c.oid) ilike '%tipo%'
        or pg_get_constraintdef(c.oid) ilike '%numero_mesa%')
  loop
    execute format('alter table pedidos drop constraint %I', r.conname);
  end loop;
end $$;

update pedidos set estado = 'ENTREGADO' where estado = 'FINALIZADO';
alter table pedidos add constraint pedidos_estado_chk
  check (estado in ('RECIBIDO', 'EN_PREPARACION', 'LISTO', 'ENTREGADO', 'CANCELADO'));

-- Tipos: mesa, recoger, domicilio.
alter table pedidos add constraint pedidos_tipo_chk check (tipo in ('mesa', 'recoger', 'domicilio'));

alter table pedidos add constraint pedidos_mesa_chk
  check (tipo <> 'mesa' or (numero_mesa is not null and numero_mesa > 0));

commit;
