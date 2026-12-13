-- Migración 010: salón (zonas, mesero, llamados a la mesa), pedir desde la mesa, reservas,
-- configuración del negocio (impuestos, propina, medios de pago, WhatsApp), caja inicial y rol mesero.
-- Se puede ejecutar más de una vez.
begin;

-- ---------- Mesas: zona, tipo, mesero asignado y opciones ----------
alter table mesas add column if not exists zona text not null default 'Interior';
alter table mesas add column if not exists tipo text not null default 'mesa';
alter table mesas add column if not exists mesero_id int references usuarios (id) on delete set null;
alter table mesas add column if not exists unible boolean not null default true;
alter table mesas add column if not exists acepta_reservas boolean not null default true;
alter table mesas add column if not exists propina_sugerida boolean not null default true;
alter table mesas drop constraint if exists mesas_tipo_chk;
alter table mesas add constraint mesas_tipo_chk check (tipo in ('mesa', 'barra', 'sofa', 'vip'));

-- ---------- Rol mesero ----------
alter table usuarios drop constraint if exists usuarios_rol_chk;
alter table usuarios add constraint usuarios_rol_chk check (rol in ('cliente', 'cajero', 'cocina', 'admin', 'mesero'));

-- ---------- Pedidos: servido en mesa, propina e impuesto al consumo, Bre-B ----------
alter table pedidos add column if not exists servido_en timestamptz;
alter table pedidos add column if not exists propina numeric(12, 2) not null default 0;
alter table pedidos add column if not exists inc numeric(12, 2) not null default 0;
alter table pedidos drop constraint if exists pedidos_metodo_pago_chk;
alter table pedidos add constraint pedidos_metodo_pago_chk
  check (metodo_pago in ('EFECTIVO', 'TARJETA', 'NEQUI', 'DAVIPLATA', 'BREB'));

-- ---------- Jornada: dinero inicial y nota para el equipo ----------
alter table jornadas add column if not exists caja_inicial numeric(12, 2) not null default 0;
alter table jornadas add column if not exists nota text;

-- ---------- Llamados desde la mesa: llamar mesero y pedir cuenta ----------
create table if not exists llamados (
  id serial primary key,
  numero_mesa int not null,
  tipo text not null check (tipo in ('mesero', 'cuenta')),
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'ATENDIDO')),
  usuario_id int references usuarios (id) on delete set null,
  creado_en timestamptz not null default now(),
  atendido_en timestamptz
);
create index if not exists llamados_pendientes_idx on llamados (estado, numero_mesa);
alter table llamados enable row level security;

-- ---------- Reservas ----------
create table if not exists reservas (
  id serial primary key,
  nombre text not null,
  celular text not null default '',
  personas int not null check (personas between 1 and 100),
  fecha date not null,
  hora time not null,
  mesas int[] not null default '{}',
  estado text not null default 'SIN_CONFIRMAR' check (estado in ('SIN_CONFIRMAR', 'CONFIRMADA', 'CANCELADA')),
  nota text,
  creado_en timestamptz not null default now()
);
create index if not exists reservas_fecha_idx on reservas (fecha, hora);
alter table reservas enable row level security;

-- ---------- Configuración del negocio (clave -> JSON) ----------
create table if not exists negocio (
  clave text primary key,
  valor jsonb not null,
  actualizado_en timestamptz not null default now()
);
alter table negocio enable row level security;

insert into negocio (clave, valor) values
  ('info', '{"name":"Mi restaurante","city":"","whatsapp":"","hours":"","closeTime":""}'),
  ('impuestos', '{"incEnabled":false,"incRate":8,"tipEnabled":true,"tipRate":10,"electronicInvoice":false}'),
  ('medios', '["EFECTIVO","TARJETA","NEQUI","DAVIPLATA","BREB"]'),
  ('mensajes', '{"ready":"Hola {nombre}, tu pedido #{n} ya está listo para recoger. ¡Te esperamos!","onTheWay":"Hola {nombre}, tu pedido #{n} va en camino. Llegamos en unos 15 minutos.","favor":"Hola {nombre}, tu pedido #{n} tiene un producto agotado. ¿Lo cambiamos?","reservation":"Hola {nombre}, tu reserva está confirmada para el {fecha} a las {hora}."}')
on conflict (clave) do nothing;

commit;
