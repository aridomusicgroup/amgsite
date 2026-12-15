import "server-only";
import { registrarActividad, nombreDeActor } from "@/lib/actividad";
import { efectosDeTareaCompletada } from "@/lib/tarea-completar";
import { preguntaTrasPalomear, pagoParaQuienPalomeo } from "@/lib/pago-grabacion";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

/** Lo que llegue más viejo que esto ya no se palomea: alguien pudo reabrirla o rehacerla a mano. */
const VENTANA_HORAS = 48;
/** Tope por pasada; lo demás sale en la siguiente. */
const LOTE = 20;

/**
 * El palomeo del widget del iPhone ("Tareas del panel").
 *
 * El widget no tiene sesión ni puede llamar al panel: encola la tarea con `widget_tarea(id, 'hecho')`
 * (ver supabase-widget-acciones.sql) y aquí se palomea con lo MISMO que hace el
 * PATCH de /api/admin/proyecto-tareas: `completado_at`, subtareas, columna del
 * proyecto, entrega, aviso al cliente, pregunta del pago al músico y bitácora.
 *
 * Lo que en el panel es una ventanita del navegador aquí no tiene dónde salir,
 * así que va por el camino de "palomeó alguien sin sesión", que ya existe:
 * la entrega y el pago llegan como push a los admins con el enlace que las abre.
 * El previo al cliente (sólo con sesión) se queda como "Ahora no": se manda
 * cuando sea desde REAPER o el botón Previo.
 */
async function palomear(sb: SB, tareaId: string, actor: string | null): Promise<string> {
  const { data: prev } = await sb.from("proyecto_tareas")
    .select("titulo, hecho, proyecto_id, visible_cliente, es_cancion").eq("id", tareaId).maybeSingle();
  if (!prev) return "ya no existe";
  if (prev.hecho) return "ya estaba hecha";
  if (prev.es_cancion) return "canción: se palomea en el tablero";

  // `.eq("hecho", false)`: si dos pasadas coinciden, los efectos corren una sola vez.
  const { data: upd, error } = await sb.from("proyecto_tareas")
    .update({ hecho: true, completado_at: new Date().toISOString() })
    .eq("id", tareaId).eq("hecho", false).select("id");
  if (error) throw new Error(error.message);
  if (!upd?.length) return "ya estaba hecha";

  const titulo = (prev.titulo as string) || "una tarea";
  const proyectoId = (prev.proyecto_id as string | null) ?? null;
  const correo = actor || "";

  await efectosDeTareaCompletada(sb, {
    tareaId, proyectoId, titulo,
    visibleCliente: (prev.visible_cliente as boolean | null) ?? null,
    actor: correo,
  });

  const quien = await nombreDeActor(sb, actor);
  try {
    await pagoParaQuienPalomeo(
      sb,
      await preguntaTrasPalomear(sb, { proyectoId, temaId: null, titulo }),
      { esAdmin: false, quien: `${quien} palomeó “${titulo}”` },
    );
  } catch (e) { console.error("widget pago-musico:", e); }

  await registrarActividad(sb, {
    tipo: "tarea_completada",
    titulo: `${quien} completó la tarea “${titulo}” ✅`,
    actor: correo || null, proyecto_id: proyectoId, tarea_id: tareaId,
    meta: { origen: "widget" },
  });
  return "ok";
}

/**
 * Procesa lo que el widget dejó en cola (lo llama el cron de recordatorios, cada
 * 5 min). Devuelve cuántas tomó. Nunca toma la misma dos veces.
 */
export async function procesarAccionesWidget(sb: SB): Promise<number> {
  const desde = new Date(Date.now() - VENTANA_HORAS * 3600_000).toISOString();
  const { data: pend, error } = await sb.from("widget_acciones")
    .select("id").is("procesado_at", null).gte("creado_at", desde)
    .order("creado_at", { ascending: true }).limit(LOTE);
  if (error) {
    // Sin supabase-widget-acciones.sql todavía: no hay nada que procesar.
    if (/widget_acciones/i.test(error.message)) return 0;
    throw new Error(error.message);
  }

  let n = 0;
  for (const { id } of pend ?? []) {
    // Reclamarla primero: si dos pasadas del cron se enciman, sólo una la toma.
    const { data: fila } = await sb.from("widget_acciones")
      .update({ procesado_at: new Date().toISOString() })
      .eq("id", id).is("procesado_at", null)
      .select("tarea_id, accion, actor_email").maybeSingle();
    if (!fila) continue;
    n++;
    let resultado: string;
    try {
      resultado = fila.accion === "hecho"
        ? await palomear(sb, fila.tarea_id as string, (fila.actor_email as string | null) ?? null)
        : "acción desconocida";
    } catch (e) {
      console.error("widget-acciones:", e);
      resultado = `error: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
    }
    await sb.from("widget_acciones").update({ resultado }).eq("id", id);
  }
  return n;
}
