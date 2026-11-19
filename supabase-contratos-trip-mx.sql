-- ============================================================================
-- CONTRATOS DE LAS ROLAS TERMINADAS DE TRiP MX (P0065 · Juanjo Pemberthy)
-- 2026-11-19 · Se puede correr más de una vez: no duplica.
--
-- Crea UN contrato en BORRADOR por cada rola de `v_contratar` (ahora: LA KHABALAH
-- y EFÍMERO), ligado al proyecto, a la venta y a la cotización COT-0063.
-- NO envía nada. Después, en Cotizaciones → Contratos: revisa el monto, completa
-- la dirección del cliente si falta (es obligatoria para enviar) y mándalos desde
-- ahí. Palomea "Mandar contrato" de cada rola cuando salgan.
--
-- MONTO: la parte proporcional del total de COT-0063 según lo cotizado para cada
-- tema (sus conceptos × precio unitario); el total ya trae descuentos y crédito.
-- Es una aproximación: si pactaron otra cifra por rola, se corrige en el panel
-- antes de enviar (el contrato es un borrador).
-- PLANTILLA: 'produccion' (producción a la medida, un trabajo). Cambia
-- `v_tipo` a 'ep_album' si prefieres el texto del disco completo. Los textos
-- legales siguen sin revisión de abogado.
--
-- Cuando termine PROFECÍA: agrégala a `v_contratar` y vuelve a correr (las que ya
-- tienen contrato se saltan).
-- Para deshacer lo creado aquí (mientras sigan en borrador):
--   delete from public.contratos where creado_por = 'sql-trip-mx' and estado = 'borrador';
-- ============================================================================

do $$
declare
  p      uuid := '2659cc4f-1a62-4787-a34e-c2060095c2b3';  -- P0065 TRiP MX
  cot_id uuid := 'c58f0538-35c5-471b-862f-118df78e309a';  -- COT-0063
  kh     uuid := 'b45b7937-9d74-4a40-aa44-20f39e51b951';  -- tema LA KHABALAH
  ef     uuid := '62f07f35-fe8b-4794-826e-5cb038abb2bb';  -- tema EFÍMERO
  pr     uuid := '81b5ab29-fd74-4eb7-be1d-2845716e074a';  -- tema PROFECÍA
  v_temas     uuid[] := array[kh, ef, pr];  -- todo el disco: de aquí se reparte el monto
  v_contratar uuid[] := array[kh, ef];      -- los que se contratan ahora
  v_tipo      text   := 'produccion';
  proy record;
  cot  record;
  con  record;
  t    record;
  v_disco    text;
  v_concepto text;
  v_share    numeric;
  v_monto    numeric;
  v_num      int;
  v_folio    text;
begin
  select id, titulo, contacto_id, venta_id into proy from public.proyectos where id = p;
  if proy.id is null then raise exception 'No existe el proyecto TRiP MX (P0065)'; end if;

  select * into cot from public.cotizaciones where id = cot_id;
  if cot.id is null then raise exception 'No existe la cotización COT-0063'; end if;

  select nombre, email, telefono, direccion into con from public.contactos where id = proy.contacto_id;

  -- Título sin la bandera/emoji (el PDF sólo lleva caracteres latinos).
  v_disco := btrim(regexp_replace(coalesce(proy.titulo, 'TRiP MX'), '[^ -ÿ]', '', 'g'));

  for t in
    select x.id, x.titulo, x.peso, sum(x.peso) over () as suma
    from (
      select ta.id, ta.titulo, ta.orden,
             coalesce((
               select sum(coalesce((it->>'unitPrice')::numeric, 0))
               from jsonb_array_elements(coalesce(cot.items, '[]'::jsonb)) it
               where it->>'label' in (select jsonb_array_elements_text(coalesce(ta.conceptos, '[]'::jsonb)))
             ), 0) as peso
      from public.proyecto_tareas ta
      where ta.proyecto_id = p and ta.id = any(v_temas)
    ) x
    order by x.orden
  loop
    continue when not (t.id = any(v_contratar));

    v_share := case when t.suma > 0 then t.peso / t.suma else 1.0 / array_length(v_temas, 1) end;
    v_monto := round(coalesce(cot.total, 0) * v_share, 2);
    if v_monto <= 0 then
      raise exception 'COT-0063 no trae monto para "%": revisa la cotización', t.titulo;
    end if;

    v_concepto := btrim(t.titulo) || ' (tema de ' || v_disco || ')';

    -- "Ya tiene contrato" se decide por el NOMBRE de la rola (no por el título del
    -- disco, que cambia si lo renombran): igual que el código que los crea solo.
    if exists (
      select 1 from public.contratos c
      where (c.proyecto_id = p or c.cotizacion_id = cot_id)
        and c.estado <> 'cancelado'
        and c.concepto ~ '\S\s+\(tema de .+\)\s*$'
        and lower(btrim(regexp_replace(c.concepto, '\s*\(tema de .*\)\s*$', ''))) = lower(btrim(t.titulo))
    ) then
      raise notice 'Ya tiene contrato: %', v_concepto;
      continue;
    end if;

    select coalesce(max(nullif(regexp_replace(c.folio, '\D', '', 'g'), '')::int), 0) + 1
      into v_num from public.contratos c where c.folio like 'CONT-%';
    v_folio := 'CONT-' || lpad(v_num::text, 4, '0');

    insert into public.contratos (
      folio, tipo, cotizacion_id, venta_id, proyecto_id, contacto_id,
      cliente_nombre, cliente_email, cliente_telefono, cliente_direccion,
      moneda, monto, tipo_cambio, monto_mxn, concepto, estado, creado_por, notas
    ) values (
      v_folio, v_tipo, cot_id, proy.venta_id, p, proy.contacto_id,
      coalesce(nullif(btrim(con.nombre), ''), cot.cliente_nombre),
      lower(coalesce(nullif(btrim(con.email), ''), cot.cliente_email)),
      coalesce(nullif(btrim(con.telefono), ''), cot.cliente_telefono),
      nullif(btrim(con.direccion), ''),
      upper(coalesce(cot.moneda, 'MXN')), v_monto, cot.tipo_cambio,
      case when coalesce(cot.total_mxn, 0) > 0 then round(cot.total_mxn * v_share, 2)
           when upper(coalesce(cot.moneda, 'MXN')) = 'MXN' then v_monto end,
      v_concepto, 'borrador', 'sql-trip-mx',
      'Generado por SQL: monto = parte proporcional de COT-0063 según lo cotizado para este tema. Revisar antes de enviar.'
    );
    raise notice 'Contrato % creado: % por %', v_folio, v_concepto, v_monto;
  end loop;
end $$;

-- REVISIÓN 1: los contratos de TRiP MX. Cada uno debe traer su monto y, para poder
-- ENVIARLO, la dirección del cliente (si dice FALTA, agrégala en Clientes).
select c.folio, c.concepto, c.tipo, c.moneda, c.monto, c.monto_mxn, c.estado,
       c.cliente_nombre, c.cliente_email,
       coalesce(c.cliente_direccion, '⚠ FALTA la dirección') as direccion
from public.contratos c
where c.proyecto_id = '2659cc4f-1a62-4787-a34e-c2060095c2b3'
order by c.created_at, c.folio;

-- REVISIÓN 2: lo cotizado vs. lo repartido en los contratos de arriba (no cancelados).
-- La diferencia es la parte de la rola que aún no se contrata (PROFECÍA).
select q.folio as cotizacion, q.moneda, q.total as total_cotizado,
       coalesce(sum(c.monto) filter (where c.estado <> 'cancelado'), 0) as repartido_en_contratos,
       q.total - coalesce(sum(c.monto) filter (where c.estado <> 'cancelado'), 0) as falta_por_contratar
from public.cotizaciones q
left join public.contratos c on c.cotizacion_id = q.id and c.proyecto_id = '2659cc4f-1a62-4787-a34e-c2060095c2b3'
where q.id = 'c58f0538-35c5-471b-862f-118df78e309a'
group by q.id;
