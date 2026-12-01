/**
 * Cuál previo es "la pista de referencia" de una asignación del portal /musico.
 *
 * Módulo puro, sin imports: lo usan `musico-data.ts` (que pinta la tarjeta), la
 * ruta que reproduce el audio y `npm test`. La regla vive en UN lugar porque
 * antes la tarjeta y —ahora— el reproductor tienen que coincidir: si cada uno
 * eligiera por su cuenta, el botón de escuchar podría tocar una canción distinta
 * de la que la tarjeta anuncia.
 */

export interface ArchivoDeRender {
  archivo: string;
  id: string;
}

export interface FilaReferencia {
  id: string;
  proyecto_id: string;
  tarea_id: string | null;
  enlace_publico: string | null;
  drive_urls: { archivo?: string; id?: string }[] | null;
  /** Lo que `avisarMusicoDeRender` dejó en el trabajo (ver `paqueteUrl`). */
  opciones?: Record<string, unknown> | null;
}

/**
 * El enlace del proyecto de REAPER para grabar de ESTA fila, o null.
 *
 * Sale de `opciones.paqueteUrl`, que el aviso escribe sólo cuando el zip ya se hizo
 * público: así el portal jamás ofrece un enlace que Drive responda con "pide
 * acceso". Se valida que sea un enlace de Drive porque `opciones` es JSON libre.
 */
export function proyectoReaperDe(fila: Pick<FilaReferencia, "opciones"> | null): string | null {
  const url = fila?.opciones?.paqueteUrl;
  return typeof url === "string" && url.startsWith("https://drive.google.com/") ? url : null;
}

/**
 * El previo que le corresponde a una asignación. `filas` viene del más nuevo al
 * más viejo, tal como la consulta las devuelve.
 *
 * - Si hay uno de SU tarea, ese.
 * - Si no, y no es un tema de EP, el más nuevo del proyecto.
 * - Un tema de EP NUNCA cae al del disco: en TRiP MX la tarjeta de PROFECÍA
 *   anunciaba el previo de EFÍMERO porque los dos temas compartían proyecto.
 */
export function elegirReferencia<T extends FilaReferencia>(
  filas: readonly T[],
  d: { tareaId: string | null; proyectoId: string; esTema: boolean },
): T | null {
  if (d.tareaId) {
    const propia = filas.find((f) => f.tarea_id === d.tareaId);
    if (propia) return propia;
  }
  if (d.esTema) return null;
  return filas.find((f) => f.proyecto_id === d.proyectoId) ?? null;
}

const ES_AUDIO = /\.(wav|mp3)$/i;

/**
 * El archivo de Drive que se reproduce: el primer AUDIO del render. null si no hay
 * ninguno usable. Se pide audio —y no "el primero que haya"— porque un previo
 * de músico puede viajar con su proyecto de REAPER en un .zip, que no se oye.
 */
export function archivoDeReferencia(fila: Pick<FilaReferencia, "drive_urls"> | null): ArchivoDeRender | null {
  const audio = fila?.drive_urls?.find((a) => a?.id && ES_AUDIO.test(a.archivo ?? ""));
  if (!audio?.id) return null;
  return { archivo: String(audio.archivo ?? ""), id: audio.id };
}

const TIPOS: Record<string, string> = { wav: "audio/wav", mp3: "audio/mpeg" };

/** El tipo MIME para el reproductor; lo que no es audio conocido no se anuncia como audio. */
export function tipoDeAudio(nombre: string): string {
  const ext = nombre.split(".").pop()?.toLowerCase() ?? "";
  return TIPOS[ext] ?? "application/octet-stream";
}
