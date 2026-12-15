-- Widget del iPhone ("Tareas del panel"): sus botones Mañana y Hecha.
--
-- El widget no tiene sesión del panel: entra por el conector de Supabase de
-- Claude y sólo llama a `widget_tarea(id, accion)`.
--
-- · "manana": le pone a la tarea el día de mañana. Es lo mismo que hace el
--   botón Mañana de Hoy (PATCH con `fecha`, que no deja bitácora ni avisos).
-- · "hecho": NO palomea aquí. Palomear dispara cosas que viven en el código del
--   panel (columna del proyecto, subtareas, correo al cliente, pago al músico,
--   entrega). Así que se encola en `widget_acciones`, y el panel la procesa con
--   el MISMO código del tablero (lib/widget-acciones.ts) en la siguiente pasada
--   del cron de recordatorios (cada 5 min). El widget la deja de enseñar al
--   instante: su consulta salta lo que está en cola.
--
-- Sólo toca tareas abiertas de Luis. Nadie la puede llamar por la API pública.

create table if not exists public.widget_acciones (
  id bigint generated always as identity primary key,
  tarea_id uuid not null references public.proyecto_tareas(id) on delete cascade,
  accion text not null check (accion in ('hecho')),
  actor_email text,
  creado_at timestamptz not null default now(),
  procesado_at timestamptz,
  resultado text
);

create index if not exists widget_acciones_pendientes
  on public.widget_acciones (creado_at) where procesado_at is null;

-- Sin políticas a propósito: sólo el panel (service_role) y el dueño la tocan.
alter table public.widget_acciones enable row level security;

create or replace function public.widget_tarea(p_tarea uuid, p_accion text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quien record;
  v_tarea record;
  v_manana date := (now() at time zone 'America/Mexico_City')::date + 1;
begin
  select id, email into v_quien
    from equipo where activo and nombre ilike 'Luis%' order by created_at limit 1;
  if v_quien.id is null then return 'sin_responsable'; end if;

  select id, es_cancion into v_tarea
    from proyecto_tareas
   where id = p_tarea and responsable_id = v_quien.id and hecho = false;
  if v_tarea.id is null then return 'no_esta'; end if;

  if p_accion = 'manana' then
    update proyecto_tareas set fecha = v_manana where id = p_tarea;
    return 'movida';
  end if;

  if p_accion = 'hecho' then
    -- Igual que en Hoy: una canción de EP se palomea en el tablero (marcaría todas sus subtareas).
    if coalesce(v_tarea.es_cancion, false) then return 'cancion'; end if;
    if not exists (select 1 from widget_acciones where tarea_id = p_tarea and procesado_at is null) then
      insert into widget_acciones (tarea_id, accion, actor_email) values (p_tarea, 'hecho', v_quien.email);
    end if;
    return 'en_cola';
  end if;

  return 'accion_invalida';
end;
$$;

revoke all on function public.widget_tarea(uuid, text) from public, anon, authenticated;
