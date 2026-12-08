-- Liga un proyecto "Beat para canal" con el beat que ya salió a la tienda.
-- Con esto el proyecto deja de aparecer en Beats → "Por publicar".
-- Se puede correr más de una vez sin problema.
alter table public.proyectos add column if not exists beat_id text;
