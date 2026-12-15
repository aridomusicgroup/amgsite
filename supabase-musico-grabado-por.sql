-- "A Charly lo graba Diego guerra" (15-dic-2026).
--
-- Charly toca el trombón pero no graba ni sube: lo graba Diego guerra, que es
-- productor. Esta liga dice quién graba a quién:
--   · asignar a Charly a una grabación asigna solo también a Diego;
--   · el portal de Charly es de consulta (sin subir) y dice "Te graba Diego";
--   · el de Diego dice "grabas a Charly".
-- Sin la columna el sitio funciona como antes (las lecturas la toleran).

alter table public.musicos
  add column if not exists grabado_por uuid references public.musicos(id) on delete set null;

alter table public.musicos drop constraint if exists musicos_grabado_por_no_si_mismo;
alter table public.musicos
  add constraint musicos_grabado_por_no_si_mismo check (grabado_por is null or grabado_por <> id);

comment on column public.musicos.grabado_por is
  'Quién graba y sube las pistas de este músico (ej. a Charly lo graba Diego guerra). Su portal queda de consulta.';

-- Charly → Diego guerra
update public.musicos
   set grabado_por = 'a8dd121e-9dce-472b-9825-9f00d45142f9', updated_at = now()
 where id = 'a41bdeee-e571-4403-a282-c13f85697d30';
