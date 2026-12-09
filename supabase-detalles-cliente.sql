-- ============================================================================
-- DETALLES DEL PROYECTO que ve y completa el cliente · 2026-12-09
-- Correr en el SQL Editor de Supabase. Se puede correr más de una vez.
-- ============================================================================
-- Qué habilita (todo en /cuenta/pedido/<id>):
--   · El cliente VE los detalles de su proyecto (tonalidad, BPM, compás, entrega…).
--   · Puede LLENAR tonalidad / BPM / compás si el estudio aún no los puso, y dejar
--     comentarios y referencias de su producción.
--   · En un EP/álbum, cada canción lleva los suyos (proyecto_tareas).
--   · Al crear el proyecto se le avisa por correo que ya puede agregar detalles.
--
-- Cómo se sabe qué es "del cliente" y qué "del estudio":
--   `campos_cliente` guarda la lista de campos (tonalidad/bpm/compas) que escribió
--   el cliente. Un campo con valor que NO está en esa lista lo puso el estudio, y el
--   cliente ya no lo puede pisar. Si el equipo cambia un valor, sale de la lista.
--   Las filas que ya existen quedan con la lista vacía: lo que ya tienen valor queda
--   del estudio, y lo vacío lo puede llenar el cliente (mientras siga en cola).
--
-- El BPM y el compás NO necesitan nada más para llegar a REAPER: el script del
-- estudio (reaper-sync/tempo.js) ya lee `bpm` y `compas` del panel y los pone en el
-- .rpp mientras nadie lo haya guardado, sin importar quién los escribió.
--
-- Sin este SQL el sitio sigue funcionando: la tarjeta del cliente se muestra en
-- solo lectura, y el correo de "ya creamos tu proyecto" NO sale (no se puede
-- marcar como enviado, y se prefiere no mandarlo a mandarlo dos veces).
-- ============================================================================

-- Proyecto: comentarios generales, qué campos escribió el cliente, cuándo fue lo
-- último que tocó, y cuándo se le avisó que su proyecto ya existe.
alter table public.proyectos add column if not exists brief_cliente        text;
alter table public.proyectos add column if not exists campos_cliente       text[] not null default '{}';
alter table public.proyectos add column if not exists detalles_cliente_at  timestamptz;
alter table public.proyectos add column if not exists detalles_avisado_at  timestamptz;

-- Canción (tema de un EP/álbum): sus notas y qué campos escribió el cliente.
alter table public.proyecto_tareas add column if not exists notas_cliente  text;
alter table public.proyecto_tareas add column if not exists campos_cliente text[] not null default '{}';

-- REVISIÓN: deben salir las 6 columnas.
select table_name, column_name
from information_schema.columns
where table_schema = 'public'
  and ((table_name = 'proyectos'       and column_name in ('brief_cliente', 'campos_cliente', 'detalles_cliente_at', 'detalles_avisado_at'))
    or (table_name = 'proyecto_tareas' and column_name in ('notas_cliente', 'campos_cliente')))
order by table_name, column_name;
