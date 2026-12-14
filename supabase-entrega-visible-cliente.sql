-- La fecha de entrega de una producción NO se le enseña al cliente, salvo que
-- el equipo palomee "El cliente ve la fecha" en la ficha del proyecto.
-- Todos los proyectos (los de antes y los nuevos) empiezan ocultos.
-- Corrido el 14-dic-2026 con el conector de Supabase.

alter table public.proyectos
  add column if not exists entrega_visible_cliente boolean not null default false;

comment on column public.proyectos.entrega_visible_cliente is
  'Si el cliente ve la fecha de entrega (estimada y real) en su cuenta. Por default no.';
