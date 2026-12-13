-- Migración 001: pedidos completos, historial estable, categorías unificadas y RLS.
-- Se puede ejecutar más de una vez sin problema.
begin;

-- ---------- pedidos ----------
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'pedidos' and column_name = 'nota') then
    alter table pedidos rename column nota to observaciones;
  end if;
end $$;

alter table pedidos add column if not exists observaciones text not null default '';
alter table pedidos add column if not exists celular text not null default '';
alter table pedidos add column if not exists tipo text;
alter table pedidos add column if not exists numero_mesa int;
alter table pedidos add column if not exists motivo_cancelacion text;
alter table pedidos add column if not exists actualizado_en timestamptz not null default now();

-- Estados antiguos -> estados nuevos
update pedidos set estado = upper(estado);
update pedidos set estado = 'FINALIZADO' where estado = 'PAGADO';
update pedidos set estado = 'RECIBIDO'
  where estado not in ('RECIBIDO', 'EN_PREPARACION', 'FINALIZADO', 'CANCELADO');
update pedidos set tipo = 'recoger' where tipo is null;

alter table pedidos alter column estado set default 'RECIBIDO';
alter table pedidos alter column tipo set not null;

alter table pedidos drop constraint if exists pedidos_estado_chk;
alter table pedidos add constraint pedidos_estado_chk
  check (estado in ('RECIBIDO', 'EN_PREPARACION', 'FINALIZADO', 'CANCELADO'));

alter table pedidos drop constraint if exists pedidos_tipo_chk;
alter table pedidos add constraint pedidos_tipo_chk check (tipo in ('mesa', 'recoger'));

alter table pedidos drop constraint if exists pedidos_mesa_chk;
alter table pedidos add constraint pedidos_mesa_chk
  check (tipo = 'recoger' or (numero_mesa is not null and numero_mesa > 0));

create index if not exists pedidos_estado_fecha_idx on pedidos (estado, creado_en desc);
create index if not exists pedidos_fecha_idx on pedidos (creado_en desc);

-- ---------- detalle_pedido ----------
-- Se guarda el nombre y el precio del momento: el historial no cambia si luego editas o borras el producto.
alter table detalle_pedido add column if not exists nombre_producto text;

update detalle_pedido d
   set nombre_producto = p.titulo
  from productos p
 where d.producto_id = p.id and d.nombre_producto is null;
update detalle_pedido set nombre_producto = '(producto eliminado)' where nombre_producto is null;
alter table detalle_pedido alter column nombre_producto set not null;

alter table detalle_pedido alter column producto_id drop not null;
alter table detalle_pedido drop constraint if exists detalle_pedido_producto_id_fkey;
alter table detalle_pedido add constraint detalle_pedido_producto_id_fkey
  foreign key (producto_id) references productos (id) on delete set null;

create index if not exists detalle_pedido_pedido_idx on detalle_pedido (pedido_id);

-- ---------- categorías duplicadas ("platos" / "Platos" / " PLATOS ") ----------
update productos
   set categoria = case
     when btrim(regexp_replace(categoria, '\s+', ' ', 'g')) = '' then 'General'
     else upper(left(btrim(regexp_replace(categoria, '\s+', ' ', 'g')), 1))
          || lower(substr(btrim(regexp_replace(categoria, '\s+', ' ', 'g')), 2))
   end;

-- ---------- seguridad ----------
-- Con RLS activo y sin políticas, la API pública de Supabase no puede leer ni escribir estas tablas.
-- El servidor entra directo a Postgres con el usuario "postgres", que no se ve afectado.
alter table productos enable row level security;
alter table pedidos enable row level security;
alter table detalle_pedido enable row level security;

commit;
