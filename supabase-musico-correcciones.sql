-- ============================================================================
-- Correcciones a músicos externos (2026-12-23)
-- ============================================================================
-- El cliente pide un cambio en el trombón o las charchetas. Antes era una tarea
-- suelta: al músico no le llegaba nada y su portal ya no mostraba la canción
-- (la "Grabar X" estaba palomeada). Esta tabla es el pedido de corrección.
--
-- Sólo se guarda si sigue abierta, aprobada o cancelada: por dónde va (pedida,
-- recibida, en REAPER) se calcula de `musico_archivos` (lib/musico-correccion.ts).
--
-- Correr en el SQL Editor de Supabase ANTES de desplegar. Idempotente.
-- ============================================================================
create table if not exists public.musico_correcciones (
  id             uuid primary key default gen_random_uuid(),
  asignacion_id  uuid not null references public.musico_asignaciones(id) on delete cascade,
  -- La tarea del cambio: se cierra al aprobar la corrección.
  tarea_id       uuid          references public.proyecto_tareas(id) on delete set null,
  ronda          int      not null default 0,        -- 0 = pedida fuera de revisión
  huecos         smallint[] not null default '{}',   -- qué canales; vacío = cualquiera
  texto          text not null,
  fecha_limite   date,
  estado         text not null default 'abierta'
                   check (estado in ('abierta', 'aprobada', 'cancelada')),
  pedida_at      timestamptz not null default now(), -- se renueva al "pedir otra vez"
  intento        int not null default 1,
  pedida_por     text,
  cerrada_at     timestamptz,
  creado_at      timestamptz not null default now()
);

-- Una abierta a la vez por asignación: dos pedidos vivos sobre la misma pista no
-- se sabría cuál responde la toma nueva.
create unique index if not exists idx_musico_correccion_abierta
  on public.musico_correcciones (asignacion_id) where estado = 'abierta';
create index if not exists idx_musico_correccion_asig
  on public.musico_correcciones (asignacion_id);

-- Igual que el resto del portal de músicos: RLS sin policies, sólo service-role.
alter table public.musico_correcciones enable row level security;

comment on table public.musico_correcciones is
  'Cambios que se le piden a un músico externo sobre una pista ya grabada.';
