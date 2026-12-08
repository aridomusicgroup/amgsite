/**
 * Reglas del "Beat para canal": un proyecto de Producción tipo `beat`, sin
 * cliente, que termina convertido en un beat de la tienda.
 *
 * Su carpeta de Drive es:
 *   Beats ARIDO / {folio} — {título} / ENTREGA / MP3 · WAV · STEMS
 *
 * Sólo ENTREGA se publica (con enlace) al ligar el link de BeatStars. Previos,
 * músicos y versiones alternas van FUERA de ella: el comprador no debe verlos,
 * y la descarga directa toma el archivo que encuentre en la subcarpeta.
 *
 * Módulo puro y sin imports a propósito: lo prueban con `node --test`.
 */

export type FormatoEntrega = "MP3" | "WAV" | "STEMS";
export const FORMATOS_BEAT: readonly FormatoEntrega[] = ["MP3", "WAV", "STEMS"];
export const CARPETA_ENTREGA = "ENTREGA";

const ESTADOS_ABIERTOS = ["cola", "produccion", "revision", "pausado"];
const BPM_MIN = 20;
const BPM_MAX = 400;
const LARGO_TONALIDAD = 12;
const LARGO_CARPETA = 120;

export function esBeatDeCanal(p: { clase?: string | null; tipo?: string | null }): boolean {
  return p.clase === "produccion" && p.tipo === "beat";
}

export function nombreCarpetaBeat(folio: string | null | undefined, titulo: string | null | undefined): string {
  return `${folio || "SIN-FOLIO"} — ${titulo || "Beat"}`.slice(0, LARGO_CARPETA);
}

export interface DestinoBeat {
  /** Ruta de subcarpetas dentro de la carpeta del beat. Vacía = su raíz. */
  base: string[];
  /** Cuando cada formato va a una carpeta distinta (extensión → ruta). */
  porExtension?: Record<string, string[]>;
}

/** En qué subcarpeta cae cada render. */
export function destinoDeBeat(job: { tipo: string; sufijoStems?: string; silenciado?: boolean }): DestinoBeat {
  if (job.tipo === "previo") return { base: ["PREVIOS"] };
  if (job.tipo === "musico") return { base: ["MUSICOS"] };
  if (job.tipo === "stems") {
    return job.sufijoStems ? { base: [`STEMS${job.sufijoStems}`] } : { base: [CARPETA_ENTREGA, "STEMS"] };
  }
  if (job.silenciado) return { base: ["VERSIONES"] };
  return { base: [], porExtension: { mp3: [CARPETA_ENTREGA, "MP3"], wav: [CARPETA_ENTREGA, "WAV"] } };
}

/**
 * ¿Debe salir en "Por publicar"? `beatExiste` = su `beatId` sigue en el catálogo
 * (si alguien borró el beat, el proyecto vuelve a estar pendiente).
 */
export function siguePorPublicar(
  p: { estado: string; beatId: string | null; driveFolderId: string | null },
  beatExiste: boolean,
): boolean {
  if (p.estado === "cancelado") return false;
  if (p.beatId && beatExiste) return false;
  if (ESTADOS_ABIERTOS.includes(p.estado)) return true;
  // Con todas las tareas palomeadas pasa a "entregado" aunque falte el link.
  return p.estado === "entregado" && Boolean(p.driveFolderId);
}

/** La carpeta BEATSTARS del disco, deducida de lo que dejó un render. */
export function carpetaPaquete(archivos: unknown): string | null {
  if (!Array.isArray(archivos)) return null;
  for (const a of archivos) {
    if (typeof a !== "string") continue;
    const corte = a.toUpperCase().lastIndexOf("\\ENTREGABLES\\");
    if (corte > 0) return `${a.slice(0, corte)}\\BEATSTARS`;
  }
  return null;
}

/** Lo atiende reaper-sync/abrir-reaper.js, que sólo abre carpetas BEATSTARS del estudio. */
export const enlacePaquete = (ruta: string): string => `arido-reaper://paquete?ruta=${encodeURIComponent(ruta)}`;

export function formatosFaltantes(archivos: Partial<Record<FormatoEntrega, number>> | null): FormatoEntrega[] {
  return FORMATOS_BEAT.filter((f) => (archivos?.[f] ?? 0) === 0);
}

export function datosParaBeatStars(d: {
  titulo: string;
  bpm: number | null;
  tonalidad: string | null;
  etiquetas: string[];
}): string {
  return [
    `Título: ${d.titulo}`,
    d.bpm ? `BPM: ${d.bpm}` : null,
    d.tonalidad ? `Tonalidad: ${d.tonalidad}` : null,
    d.etiquetas.length ? `Etiquetas: ${d.etiquetas.join(", ")}` : null,
  ].filter(Boolean).join("\n");
}

export type FichaValida = { ok: true; bpm: number; key: string } | { ok: false; error: string };

/** BeatStars ya no manda BPM ni tonalidad: sin esto el beat sale "— BPM · —" en la tienda. */
export function validarFicha(bpm: unknown, key: unknown): FichaValida {
  const n = Math.round(Number(bpm));
  if (!Number.isFinite(n) || n < BPM_MIN || n > BPM_MAX) {
    return { ok: false, error: `Pon el BPM (entre ${BPM_MIN} y ${BPM_MAX}).` };
  }
  const k = String(key ?? "").trim();
  if (!k || k.length > LARGO_TONALIDAD) return { ok: false, error: "Pon la tonalidad (ej. Am, F#, D)." };
  return { ok: true, bpm: n, key: k };
}
