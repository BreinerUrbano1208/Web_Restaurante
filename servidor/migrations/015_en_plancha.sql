-- Cuándo pasó el pedido a la plancha (EN_PREPARACION): cocina ve un cronómetro desde ese momento.
alter table pedidos add column if not exists en_plancha_en timestamptz;
