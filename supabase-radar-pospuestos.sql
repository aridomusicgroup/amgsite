-- ============================================================================
-- RADAR "SE NOS ESTÁ PASANDO": avisos pospuestos · 2026-12-14
-- Correr en el SQL Editor de Supabase. Se puede correr más de una vez.
-- ============================================================================
-- Qué habilita (pantalla /admin/hoy):
--   · El botón "En 3 días" / "En una semana" de cada aviso del radar. El aviso
--     se esconde SÓLO para quien lo pospuso, y regresa solo el día `hasta`.
--
-- Por qué una tabla y no una columna en cada cosa: los avisos salen de 7 lugares
-- (ventas, pagos a músicos, cotizaciones, contactos, proyectos). Posponer es una
-- decisión de la PERSONA ("hoy no le escribo"), no un dato del cliente: si Luis
-- pospone un cobro, a Tozi le debe seguir saliendo.
--
-- `clave` = "<tipo>:<id>", p. ej. "cobrar:<venta_id>" o "musicos:martín montijo".
--
-- Sin este SQL el sitio sigue funcionando: la pantalla Hoy se ve completa, sólo
-- que el botón de posponer avisa que falta correr este archivo.
-- ============================================================================

create table if not exists public.radar_pospuestos (
  email       text        not null,
  clave       text        not null,
  hasta       date        not null,
  created_at  timestamptz not null default now(),
  primary key (email, clave)
);

-- Lo único que se consulta: "lo mío que todavía no regresa".
create index if not exists idx_radar_pospuestos_hasta on public.radar_pospuestos (email, hasta);

-- Sólo el servidor (service role) la lee y escribe. Nadie desde el navegador.
alter table public.radar_pospuestos enable row level security;

-- REVISIÓN: debe salir la tabla con sus 4 columnas.
select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'radar_pospuestos'
order by ordinal_position;
