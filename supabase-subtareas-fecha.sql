-- Subtareas con día (15-dic-2026).
--
-- En un EP/álbum el trabajo de verdad son los pasos de cada tema (Grabar X,
-- Mezclar, Masterizar…), que viven en proyecto_subtareas. Hasta hoy no tenían
-- día ni guardaban cuándo se palomearon, así que no podían salir en Hoy ni en
-- el calendario.
--
-- `fecha`         = el día en que se hace (igual que proyecto_tareas.fecha).
-- `completado_at` = cuándo se palomeó (para "hechas hoy").
--
-- Las dos son opcionales: el panel funciona sin ellas (sólo no enseña el día).

alter table public.proyecto_subtareas add column if not exists fecha date;
alter table public.proyecto_subtareas add column if not exists completado_at timestamptz;

-- Lo ya palomeado no tiene hora: se deja vacío (no se inventa).
