// Miniaturas de las publicaciones de Instagram. Los enlaces que da Meta caducan
// en unos 4 días, así que hay que renovarlos aunque la publicación sea vieja.
import type { IgMedia } from "./meta";

export interface FilaMiniatura { cuenta_id: string; media_id: string; thumbnail_url: string }

/** En videos y reels `media_url` es el .mp4, por eso manda `thumbnail_url`. */
export function miniaturaDe(m: IgMedia): string | null {
  return m.thumbnail_url ?? m.media_url ?? null;
}

/** Filas para renovar sólo la miniatura de publicaciones que ya están guardadas. */
export function filasDeMiniaturas(cuentaId: string, media: IgMedia[], guardadas: ReadonlySet<string>): FilaMiniatura[] {
  return media.flatMap((m) => {
    const url = miniaturaDe(m);
    return url && guardadas.has(m.id) ? [{ cuenta_id: cuentaId, media_id: m.id, thumbnail_url: url }] : [];
  });
}
