-- YA CORRIDO el 15-dic-2026 (migración ventas_pago_pendiente).
--
-- Una venta sin renglones en `pagos` se da por cobrada al 100% (regla histórica).
-- `pago_pendiente = true` dice lo contrario: el cliente no ha pagado nada y debe
-- el total. Se prende sola al borrar el ÚNICO pago de una venta.
alter table public.ventas add column if not exists pago_pendiente boolean not null default false;
comment on column public.ventas.pago_pendiente is 'true = el cliente no ha pagado nada: sin pagos NO se asume cobrada (se marca al borrar el único pago).';

-- I0146 (Emilio Pérez, mezcla de voces $1,500): el pago que tenía era el
-- finiquito de I0123 y se borró; no ha pagado nada de esta venta.
update public.ventas set pago_pendiente = true where folio = 'I0146' and id = '81dec907-eff5-4d38-b3e4-e60c0645704c';

-- Y se le quitó la compra "de contado" que esa venta le había sumado:
-- update contactos set pagos_contado_total = pagos_contado_total - 1, monto_contado_historico = monto_contado_historico - 1500 where id = 'e6ff1ea5-2575-4777-b7d2-bc74575b682d';
-- update ventas set fidelidad_contada = false where id = '81dec907-eff5-4d38-b3e4-e60c0645704c';
