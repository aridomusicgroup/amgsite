// Las publicaciones de un beat, completadas con lo que ya sabemos de cada reel.
import type { PublicacionBeat } from "./beat-admin";

export interface ReelLigado {
  id: string;
  thumbnail_url: string | null;
  reproducciones: number | null;
  likes: number | null;
  comentarios: number | null;
}

/**
 * La `miniatura` guardada de un reel es una copia del enlace del día en que se
 * ligó, e Instagram lo caduca a los pocos días. La buena es la de
 * `social_posts`, que la sincronización renueva.
 */
export function conDatosDelReel(filas: Omit<PublicacionBeat, "metricas">[], reels: ReelLigado[]): PublicacionBeat[] {
  const porId = new Map(reels.map((r) => [r.id, r]));
  return filas.map((p) => {
    const reel = p.social_post_id ? porId.get(p.social_post_id) : undefined;
    if (!reel) return { ...p, metricas: null };
    return {
      ...p,
      miniatura: reel.thumbnail_url ?? p.miniatura,
      metricas: {
        reproducciones: Number(reel.reproducciones) || 0,
        likes: Number(reel.likes) || 0,
        comentarios: Number(reel.comentarios) || 0,
      },
    };
  });
}
