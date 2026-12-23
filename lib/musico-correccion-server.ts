import "server-only";
import {
  avanceDeCorreccion, type ArchivoDeCorreccion, type AvanceCorreccion, type Correccion, type EstadoCorreccion,
} from "@/lib/musico-correccion";
import { archivoDeReferencia, type ArchivoDeRender, type FilaReferencia } from "@/lib/musico-referencia";

/**
 * Lo que el servidor lee de las correcciones a músicos.
 *
 * Todo es tolerante a que `supabase-musico-correcciones.sql` no se haya corrido:
 * sin la tabla no hay correcciones y el portal sigue exactamente como antes.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;
type Fila = Record<string, unknown>;

export const COLS_CORRECCION =
  "id, asignacion_id, tarea_id, ronda, huecos, texto, fecha_limite, estado, pedida_at, intento";

export function correccionDeFila(f: Fila): Correccion {
  return {
    id: f.id as string,
    asignacionId: f.asignacion_id as string,
    tareaId: (f.tarea_id as string | null) ?? null,
    ronda: Number(f.ronda) || 0,
    huecos: ((f.huecos as number[] | null) ?? []).map(Number),
    texto: String(f.texto ?? ""),
    fechaLimite: (f.fecha_limite as string | null) ?? null,
    estado: f.estado as EstadoCorreccion,
    pedidaAt: f.pedida_at as string,
    intento: Number(f.intento) || 1,
  };
}

/** Las correcciones abiertas de esas asignaciones, por asignación. */
export async function correccionesAbiertas(sb: SB, asignacionIds: string[]): Promise<Map<string, Correccion>> {
  const out = new Map<string, Correccion>();
  if (!asignacionIds.length) return out;
  const { data, error } = await sb.from("musico_correcciones")
    .select(COLS_CORRECCION).in("asignacion_id", asignacionIds).eq("estado", "abierta");
  if (error) return out;
  for (const f of (data ?? []) as Fila[]) out.set(f.asignacion_id as string, correccionDeFila(f));
  return out;
}

/**
 * Si esa asignación tiene una corrección abierta que sus archivos ya responden.
 * Lo usa la subida, para que el aviso al equipo diga que llegó LA corrección.
 */
export async function correccionRespondida(
  sb: SB, asignacionId: string,
): Promise<{ correccion: Correccion; avance: AvanceCorreccion } | null> {
  try {
    const correccion = (await correccionesAbiertas(sb, [asignacionId])).get(asignacionId);
    if (!correccion) return null;
    const { data } = await sb.from("musico_archivos")
      .select("clase, slot, subido_at, importado_at, retirar_at").eq("asignacion_id", asignacionId);
    const vivos = ((data ?? []) as (ArchivoDeCorreccion & { retirar_at?: string | null })[]).filter((a) => !a.retirar_at);
    const avance = avanceDeCorreccion(correccion, vivos);
    return avance === "pedida" ? null : { correccion, avance };
  } catch {
    return null;
  }
}

/**
 * La mezcla con la que va el proyecto: el último previo renderizado desde REAPER
 * para el cliente (no el de un músico). Es sobre lo que se corrige.
 */
export async function mezclaActual(sb: SB, proyectoId: string, temaId: string | null): Promise<ArchivoDeRender | null> {
  try {
    let q = sb.from("render_jobs")
      .select("id, proyecto_id, tarea_id, enlace_publico, drive_urls, created_at")
      .eq("proyecto_id", proyectoId).eq("tipo", "previo").eq("estado", "listo")
      .eq("origen", "reaper").is("musico_id", null);
    // Un tema de EP nunca cae a la mezcla de otro tema.
    if (temaId) q = q.eq("tarea_id", temaId);
    const { data } = await q.order("created_at", { ascending: false }).limit(1);
    return archivoDeReferencia(((data ?? [])[0] as FilaReferencia | undefined) ?? null);
  } catch {
    return null;
  }
}
