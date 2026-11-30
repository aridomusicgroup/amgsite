-- I0138 · Mezcla de voces — SRT (Gabriel Morales Chávez) · $1,500 por Zelle.
--
-- Se registró pagada completa (sin anticipo) y por eso NO quedó ningún renglón en
-- `pagos`: el resto del panel la daba por cobrada, pero "Preparar entrega" exige un
-- pago real y le habría dicho a Gabriel que debía los $1,500.
--
-- La causa ya está arreglada en el código (`pagoAlRegistrar`): las ventas nuevas
-- escriben su pago al nacer. Esto sólo repara la que ya existía.
--
-- Idempotente: si I0138 ya tiene algún pago, no hace nada. Correr en el SQL Editor.

insert into pagos (venta_id, fecha, monto_mxn, tipo, medio_pago, notas)
select v.id, v.fecha, v.total_mxn, 'completo', v.medio_pago,
       'Conciliación: la venta se registró pagada completa pero sin renglón de pago'
from ventas v
where v.folio = 'I0138'
  and not exists (select 1 from pagos p where p.venta_id = v.id);

-- Verificación: debe devolver UN renglón de $1,500 tipo 'completo'.
select v.folio, v.total_mxn, p.monto_mxn, p.tipo, p.medio_pago, p.fecha
from ventas v join pagos p on p.venta_id = v.id
where v.folio = 'I0138';
