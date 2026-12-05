import "server-only";
import { avanzarEstadoPorTareas } from "@/lib/estado-auto";
import { entregaTrasPalomear, entregaParaQuienPalomeo } from "@/lib/entrega";
import { registrarActividad } from "@/lib/actividad";
import { efectosDeTareaCompletada } from "@/lib/tarea-completar";
import { pistasCompletas, retirarArchivo } from "@/lib/musico-pistas";

/**
 * Lo que pasa DESPUÉS de que una pista de músico queda registrada: retirar la que
 * reemplaza y palomear su tarea "Grabar X" cuando ya llegaron todas.
 *
 * Vive aquí, y no dentro de la ruta, porque ahora hay dos caminos hasta él: el botón
 * del portal (con cookie) y el script de REAPER (con código de envío). Es el mismo
 * código que tenía `subida-confirmada/route.ts`, movido sin cambiar su comportamiento.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;
const norm = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

/**
 * Retira las pistas anteriores de ese canal que todavía no entran a REAPER. Una
 * que ya entró se deja: sacarla del .rpp es decisión del estudio, no del portal.
 */
export async function retirarAnteriores(sb: SB, asignacionId: string, slot: number, nuevoId: string, actor: string): Promise<void> {
  try {
    const { data } = await sb.from("musico_archivos").select("id, importado_at")
      .eq("asignacion_id", asignacionId).eq("clase", "stem").eq("slot", slot).neq("id", nuevoId);
    for (const a of (data ?? []) as { id: string; importado_at: string | null }[]) {
      if (!a.importado_at) await retirarArchivo(sb, a.id, { actor, puedeImportado: false });
    }
  } catch (e) {
    // La nueva ya quedó registrada; la vieja se puede quitar a mano.
    console.error("retirar-anteriores:", e);
  }
}

/**
 * Palomea la tarea del músico cuando ya mandó todas sus pistas. Devuelve el
 * título de lo que quedó completo, o null si todavía falta algo o ya estaba.
 *
 * En un EP la asignación cuelga del TEMA, no de "Grabar X": ahí se palomea la
 * subtarea "Grabar {instrumento}" de ese tema, nunca el tema entero.
 */
export async function completarTareaDelMusico(
  sb: SB,
  d: { asignacionId: string; tareaId: string; instrumento: string; musico: { nombre: string; email: string | null } },
): Promise<string | null> {
  try {
    if (!(await pistasCompletas(sb, d.asignacionId, d.instrumento))) return null;
    const actor = d.musico.email ?? "portal-musicos";
    const { data: t } = await sb.from("proyecto_tareas")
      .select("id, titulo, hecho, proyecto_id, visible_cliente, es_cancion").eq("id", d.tareaId).maybeSingle();
    if (!t) return null;

    if (t.es_cancion) {
      const { data: subs } = await sb.from("proyecto_subtareas").select("id, titulo, hecho").eq("tarea_id", t.id);
      const sub = ((subs ?? []) as { id: string; titulo: string; hecho: boolean }[])
        .find((s) => !s.hecho && norm(s.titulo) === norm(`Grabar ${d.instrumento}`));
      if (!sub) return null;
      const { data: hecha } = await sb.from("proyecto_subtareas")
        .update({ hecho: true }).eq("id", sub.id).eq("hecho", false).select("id");
      if (!hecha?.length) return null;
      if (t.proyecto_id) await avanzarEstadoPorTareas(sb, t.proyecto_id as string, actor);
      await entregaParaQuienPalomeo(sb, await entregaTrasPalomear(sb, { subtareaId: sub.id }));
      return `${sub.titulo} · ${t.titulo}`;
    }

    if (t.hecho) return null;
    // `.eq("hecho", false)`: si alguien la palomeó en este mismo instante, no se repiten los avisos.
    const { data: hecha } = await sb.from("proyecto_tareas")
      .update({ hecho: true, completado_at: new Date().toISOString() })
      .eq("id", t.id).eq("hecho", false).select("id");
    if (!hecha?.length) return null;

    await efectosDeTareaCompletada(sb, {
      tareaId: t.id as string,
      proyectoId: (t.proyecto_id as string | null) ?? null,
      titulo: t.titulo as string,
      visibleCliente: (t.visible_cliente as boolean | null) ?? null,
      actor,
    });
    await registrarActividad(sb, {
      tipo: "tarea_completada",
      titulo: `“${t.titulo}” quedó completa: ${d.musico.nombre} mandó sus pistas ✅`,
      actor: d.musico.email ?? null,
      proyecto_id: (t.proyecto_id as string | null) ?? null,
      tarea_id: t.id as string,
    });
    return t.titulo as string;
  } catch (e) {
    // La pista ya quedó registrada; no palomear la tarea no debe tumbar la subida.
    console.error("completar-tarea-musico:", e);
    return null;
  }
}
