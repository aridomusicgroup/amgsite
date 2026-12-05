-- Ventas FANTASMA de BeatStars: 7 correos de MARKETING registrados como ventas.
--
-- El Apps Script reenvía todo lo que llega de BeatStars, y el endpoint aceptaba
-- cualquier correo con un precio en dólares como "venta". Los correos de planes con
-- descuento / Projects (Beta) / Black Friday entraron como "Licencia (BeatStars)" de
-- $179.88 USD, sin comprador. Cada uno creó además un egreso de comisión BSC-<id>.
--
-- Cómo se identificaron (auditoría del respaldo 2026-12-04 + Gmail): el folio de la
-- venta es BS-<id del mensaje de Gmail>, y los 7 mensajes son correos de BeatStars
-- que NO son avisos de venta ("Last call: up to 44% off plans", etc.).
--
--   BS-1a08d677b9dc2626  10-sep  $5.00    "Limited spots: BeatStars Projects (Beta)"
--   BS-1a0a0a5f45c95f65  14-sep  $5.00    "Projects (Beta) spots are going fast."
--   BS-1a208fcfc2207057  23-nov  $79.99   "Black Friday is live: plans and beats on sale"
--   BS-1a21342b0f7a2db0  25-nov  $179.88  "3 reasons to upgrade this Black Friday"
--   BS-1a21d9138578dc7f  27-nov  $59.99   "Black Friday: your plan is up to 44% off"
--   BS-1a22d00ad97d1df6  30-nov  $179.88  "Up to 44% off plans ends tomorrow"
--   BS-1a2325df91b750af  01-dic  $179.88  "Last call: up to 44% off plans"
--
-- Efecto: ventas infladas $12,901.07 MXN + comisiones inventadas $838.58 MXN
-- (utilidad falsa ≈ $12,062). Ninguna tiene contacto, así que no tocaron LTV ni
-- nivel de fidelidad de nadie.
--
-- OJO: las dos de septiembre (10 y 14) caen dentro del trimestre 2026-T3, ya repartido
-- (12-sep). Borrarlas baja ~$153 netos lo "ganado" de ese trimestre al recalcular.
-- Si prefieres no tocar T3, quita BS-1a08d677b9dc2626 y BS-1a0a0a5f45c95f65 de las
-- dos listas (y ajusta 7→5 en la guarda).
--
-- La del 10-sep tiene UN pago ("Conciliación: se confirmó que se cobró completa",
-- 13-sep, $81.10): una conciliación de septiembre dio por cobrada la venta falsa. Ese
-- pago (id 9b9ca1fe-…) se borra junto con la venta; cualquier OTRO pago ligado a las
-- 7 ventas detiene el script.
--
-- Todo va en una sola transacción y se detiene sin borrar nada si algo no cuadra
-- (otro número de filas, una venta con comprador o con otros pagos). Correr en el SQL Editor.
-- El arreglo de código (lib/beatstars-email.ts) evita que vuelva a pasar.

begin;

-- 1) Vista previa: deben salir 7 ventas (contacto vacío) y 7 comisiones.
select v.folio, v.fecha, v.tipo, v.monto_cobrado as usd, v.total_mxn, v.contacto_id
from ventas v
where v.folio in (
  'BS-1a08d677b9dc2626','BS-1a0a0a5f45c95f65','BS-1a208fcfc2207057','BS-1a21342b0f7a2db0',
  'BS-1a21d9138578dc7f','BS-1a22d00ad97d1df6','BS-1a2325df91b750af'
)
order by v.fecha;

select e.folio, e.fecha, e.total_mxn, e.descripcion
from egresos e
where e.folio in (
  'BSC-1a08d677b9dc2626','BSC-1a0a0a5f45c95f65','BSC-1a208fcfc2207057','BSC-1a21342b0f7a2db0',
  'BSC-1a21d9138578dc7f','BSC-1a22d00ad97d1df6','BSC-1a2325df91b750af'
)
order by e.fecha;

-- 2) Guarda: aborta si algo no es exactamente lo auditado.
do $$
declare
  n_ventas   int;
  n_egresos  int;
  n_contacto int;
  n_pagos    int;
begin
  select count(*) into n_ventas from ventas
   where folio in (
     'BS-1a08d677b9dc2626','BS-1a0a0a5f45c95f65','BS-1a208fcfc2207057','BS-1a21342b0f7a2db0',
     'BS-1a21d9138578dc7f','BS-1a22d00ad97d1df6','BS-1a2325df91b750af');

  select count(*) into n_egresos from egresos
   where folio in (
     'BSC-1a08d677b9dc2626','BSC-1a0a0a5f45c95f65','BSC-1a208fcfc2207057','BSC-1a21342b0f7a2db0',
     'BSC-1a21d9138578dc7f','BSC-1a22d00ad97d1df6','BSC-1a2325df91b750af');

  select count(*) into n_contacto from ventas
   where contacto_id is not null
     and folio in (
     'BS-1a08d677b9dc2626','BS-1a0a0a5f45c95f65','BS-1a208fcfc2207057','BS-1a21342b0f7a2db0',
     'BS-1a21d9138578dc7f','BS-1a22d00ad97d1df6','BS-1a2325df91b750af');

  select count(*) into n_pagos from pagos p
   join ventas v on v.id = p.venta_id
   where p.id <> '9b9ca1fe-6432-44f3-b72b-21fbbf4f5375'
     and v.folio in (
     'BS-1a08d677b9dc2626','BS-1a0a0a5f45c95f65','BS-1a208fcfc2207057','BS-1a21342b0f7a2db0',
     'BS-1a21d9138578dc7f','BS-1a22d00ad97d1df6','BS-1a2325df91b750af');

  if n_ventas <> 7 or n_egresos <> 7 or n_contacto <> 0 or n_pagos <> 0 then
    raise exception 'No cuadra con la auditoría (ventas=%, egresos=%, con contacto=%, con otros pagos=%). No se borró nada.',
      n_ventas, n_egresos, n_contacto, n_pagos;
  end if;
end $$;

-- 3) Borrado: el pago de conciliación, las comisiones y al final las ventas.
delete from pagos
 where id = '9b9ca1fe-6432-44f3-b72b-21fbbf4f5375';

delete from egresos
 where folio in (
   'BSC-1a08d677b9dc2626','BSC-1a0a0a5f45c95f65','BSC-1a208fcfc2207057','BSC-1a21342b0f7a2db0',
   'BSC-1a21d9138578dc7f','BSC-1a22d00ad97d1df6','BSC-1a2325df91b750af');

delete from ventas
 where folio in (
   'BS-1a08d677b9dc2626','BS-1a0a0a5f45c95f65','BS-1a208fcfc2207057','BS-1a21342b0f7a2db0',
   'BS-1a21d9138578dc7f','BS-1a22d00ad97d1df6','BS-1a2325df91b750af');

-- 4) Verificación: deben salir 0, 0 y 0.
select
  (select count(*) from pagos where id = '9b9ca1fe-6432-44f3-b72b-21fbbf4f5375') as pago_que_queda,
  (select count(*) from ventas  where folio in (
     'BS-1a08d677b9dc2626','BS-1a0a0a5f45c95f65','BS-1a208fcfc2207057','BS-1a21342b0f7a2db0',
     'BS-1a21d9138578dc7f','BS-1a22d00ad97d1df6','BS-1a2325df91b750af')) as ventas_que_quedan,
  (select count(*) from egresos where folio in (
     'BSC-1a08d677b9dc2626','BSC-1a0a0a5f45c95f65','BSC-1a208fcfc2207057','BSC-1a21342b0f7a2db0',
     'BSC-1a21d9138578dc7f','BSC-1a22d00ad97d1df6','BSC-1a2325df91b750af')) as comisiones_que_quedan;

commit;
