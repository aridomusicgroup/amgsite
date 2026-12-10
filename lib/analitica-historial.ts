// Historial diario de seguidores y alcance (lo pintan Analítica y Marketing).
import type { SupabaseClient } from "@supabase/supabase-js";

export interface AnaliticaSnapshot { fecha: string; seguidores: number | null; alcance: number | null }

const DIAS_DE_HISTORIAL = 90;

/** Los últimos días guardados, del más viejo al más nuevo. */
export async function leerHistorial(sb: SupabaseClient, cuentaId: string): Promise<AnaliticaSnapshot[]> {
  // Se piden del más nuevo al más viejo: en orden ascendente, el límite se
  // quedaba con los primeros 90 días de la historia y la pantalla se congelaba.
  const { data } = await sb.from("social_snapshots").select("fecha, seguidores, alcance")
    .eq("cuenta_id", cuentaId).order("fecha", { ascending: false }).limit(DIAS_DE_HISTORIAL);

  return (data ?? []).map((s) => ({
    fecha: s.fecha as string,
    seguidores: (s.seguidores as number | null) ?? null,
    alcance: (s.alcance as number | null) ?? null,
  })).reverse();
}
