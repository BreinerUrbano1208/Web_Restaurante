-- Valor del domicilio que el cliente pagó por transferencia junto con el pedido. No es venta, pero sí entra a la caja.
alter table pedidos add column if not exists valor_domicilio numeric(12, 2) not null default 0;
