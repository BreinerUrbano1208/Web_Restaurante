-- Guarda el nombre de quien abre y quien cierra la caja (además del rol).
alter table jornadas add column if not exists abierta_por_nombre text;
alter table jornadas add column if not exists cerrada_por_nombre text;
