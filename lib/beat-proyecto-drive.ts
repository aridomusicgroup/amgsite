import "server-only";
import { buscarOCrearCarpeta, contenidoDeCarpeta } from "@/lib/drive-oauth";
import {
  CARPETA_ENTREGA, FORMATOS_BEAT, nombreCarpetaBeat, type FormatoEntrega,
} from "@/lib/beat-proyecto";

/**
 * Las carpetas de Drive de un "Beat para canal" (ver lib/beat-proyecto.ts).
 *
 * Todo con el OAuth de la app, no con la cuenta de servicio: hasta que se publica,
 * la carpeta es privada y la cuenta de servicio no la ve.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

const RAIZ = "Beats ARIDO";
const MIME_CARPETA = "application/vnd.google-apps.folder";

/** Crea (o reencuentra) la carpeta del beat y la anota en el proyecto. */
export async function crearCarpetaDeBeat(
  sb: SB,
  proy: { id: string; folio: string | null; titulo: string | null },
): Promise<string | null> {
  // Sin padre: se busca por nombre en todo lo que la app ha creado, así la
  // carpeta se puede mover de lugar en Drive sin que nazca otra.
  const raiz = await buscarOCrearCarpeta(RAIZ, null);
  if (!raiz) return null;
  const carpeta = await buscarOCrearCarpeta(nombreCarpetaBeat(proy.folio, proy.titulo), raiz);
  if (!carpeta) return null;
  await sb.from("proyectos").update({ drive_folder_id: carpeta }).eq("id", proy.id);
  return carpeta;
}

/** Baja (creando lo que falte) por una ruta de subcarpetas. */
export async function asegurarRuta(base: string, partes: string[]): Promise<string | null> {
  let actual: string = base;
  for (const nombre of partes) {
    const siguiente = await buscarOCrearCarpeta(nombre, actual);
    if (!siguiente) return null;
    actual = siguiente;
  }
  return actual;
}

export interface CarpetasEntrega {
  entrega: string;
  subfolders: Record<FormatoEntrega, string>;
}

/** ENTREGA con sus tres subcarpetas: lo que se publica y se le entrega al comprador. */
export async function carpetasDeEntrega(carpetaBeat: string): Promise<CarpetasEntrega | null> {
  const entrega = await asegurarRuta(carpetaBeat, [CARPETA_ENTREGA]);
  if (!entrega) return null;
  const ids = await Promise.all(FORMATOS_BEAT.map((f) => asegurarRuta(entrega, [f])));
  if (ids.some((id) => !id)) return null;
  const subfolders = Object.fromEntries(FORMATOS_BEAT.map((f, i) => [f, ids[i] as string])) as Record<FormatoEntrega, string>;
  return { entrega, subfolders };
}

const subcarpetas = async (id: string) =>
  (await contenidoDeCarpeta(id)).files.filter((f) => f.mimeType === MIME_CARPETA);

/** Cuántos archivos hay hoy en cada formato. Sólo lee: no crea nada. */
export async function archivosDeEntrega(carpetaBeat: string): Promise<Partial<Record<FormatoEntrega, number>>> {
  const entrega = (await subcarpetas(carpetaBeat)).find((c) => c.name === CARPETA_ENTREGA);
  if (!entrega) return {};
  const dentro = await subcarpetas(entrega.id);
  const cuentas = await Promise.all(
    FORMATOS_BEAT.map(async (formato) => {
      const sub = dentro.find((c) => c.name === formato);
      if (!sub) return [formato, 0] as const;
      const { files } = await contenidoDeCarpeta(sub.id);
      return [formato, files.filter((f) => f.mimeType !== MIME_CARPETA).length] as const;
    }),
  );
  return Object.fromEntries(cuentas);
}
