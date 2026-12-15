/**
 * Cómo se reconoce, en un tema de EP/álbum, la subtarea donde va un músico.
 *
 * En un proyecto normal el músico se cuelga de la TAREA "Grabar Trombón". En un
 * EP esa misma tarea es una SUBTAREA de cada tema, y las subtareas no tienen
 * liga con músicos: la asignación se cuelga del tema (`musico_asignaciones.
 * tarea_id` = el tema) con su instrumento. Así ya funcionaban el portal, la
 * subida que palomea "Grabar X" y la pregunta del pago; aquí vive la regla que
 * casa una cosa con la otra para que la ventana del tema también lo enseñe.
 *
 * Módulo puro, sin imports: lo usan el navegador, el servidor y `npm test`.
 */

export const normInstrumento = (s: unknown): string =>
  String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Mismo instrumento: igual sin acentos ni mayúsculas, o uno contiene al otro.
 * Lo segundo es a propósito: la venta dice "Tololoche" y la subtarea
 * "Grabar Tololoche y/o Bajo"; el catálogo dice "Trombon" y la tarea "Trombón".
 */
export function mismoInstrumento(a: unknown, b: unknown): boolean {
  const x = normInstrumento(a), y = normInstrumento(b);
  return Boolean(x && y) && (x === y || x.includes(y) || y.includes(x));
}

/** "Grabar Charchetas" → "Charchetas". null si la tarea no es una grabación. */
export function instrumentoDeTarea(titulo: string | null | undefined): string | null {
  const m = /^\s*grabar\s+(.+?)\s*$/i.exec(String(titulo ?? ""));
  return m ? m[1] : null;
}

/**
 * El instrumento de una subtarea en la que cabe un músico externo, o null.
 * Las voces no: son del cliente (o del estudio), nunca de un músico de la lista.
 */
export function instrumentoParaMusico(titulo: string | null | undefined): string | null {
  const inst = instrumentoDeTarea(titulo);
  if (!inst) return null;
  return /^(voz|voces|vocal(es)?)\b/i.test(normInstrumento(inst)) ? null : inst;
}

export interface AsignacionInstrumento {
  musico_id: string;
  tarea_id: string | null;
  instrumento: string;
}

/** Quién graba ESE instrumento en ESE tema. */
export function asignadosA<T extends AsignacionInstrumento>(asignaciones: readonly T[], temaId: string, instrumento: string): T[] {
  return asignaciones.filter((a) => a.tarea_id === temaId && mismoInstrumento(a.instrumento, instrumento));
}

/**
 * Las asignaciones del tema que no caen en ninguna subtarea "Grabar X" (la
 * subtarea se renombró o se borró). Sin esto se volverían invisibles en la
 * ventana, aunque el músico las siga viendo en su portal.
 */
export function asignacionesSueltas<T extends AsignacionInstrumento>(
  asignaciones: readonly T[], temaId: string, titulosSubtareas: readonly string[],
): T[] {
  const insts = titulosSubtareas.map(instrumentoParaMusico).filter((x): x is string => Boolean(x));
  return asignaciones.filter((a) => a.tarea_id === temaId && !insts.some((i) => mismoInstrumento(a.instrumento, i)));
}

export interface TemaConPasos {
  id: string;
  titulo: string;
  es_cancion?: boolean | null;
  subtareas: readonly { titulo: string }[];
}

/**
 * Los OTROS temas del disco que llevan ese instrumento y donde ese músico
 * todavía no está. Es lo que permite asignar a Diego el trombón de los cuatro
 * temas de un jalón en vez de abrir cuatro ventanas.
 *
 * Ojo: el índice único de la base es (músico, tema), así que un tema donde ya
 * está por OTRO instrumento tampoco cuenta — fallaría al insertar.
 */
export function otrosTemasCon(
  temas: readonly TemaConPasos[],
  asignaciones: readonly AsignacionInstrumento[],
  temaId: string,
  instrumento: string,
  musicoId: string,
): TemaConPasos[] {
  return temas.filter((t) =>
    t.es_cancion
    && t.id !== temaId
    && t.subtareas.some((s) => mismoInstrumento(instrumentoParaMusico(s.titulo), instrumento))
    && !asignaciones.some((a) => a.tarea_id === t.id && a.musico_id === musicoId));
}

/**
 * ¿Ya quedó grabado ese instrumento?
 *
 * En un proyecto normal lo dice la tarea "Grabar X" de la asignación. En un
 * tema de EP la asignación cuelga del TEMA, que sigue abierto hasta que se
 * mezcla: ahí lo dice su subtarea "Grabar X". Sin subtarea que case (se
 * renombró o se borró) manda el tema. Sin tarea, no hay de dónde saberlo.
 */
export function grabacionHecha(
  tarea: { hecho: boolean; es_cancion?: boolean | null } | null,
  subtareas: readonly { titulo: string; hecho: boolean }[],
  instrumento: string,
): boolean {
  if (!tarea) return false;
  if (!tarea.es_cancion) return Boolean(tarea.hecho);
  const suya = subtareas.find((s) => mismoInstrumento(instrumentoParaMusico(s.titulo), instrumento));
  return Boolean(suya ? suya.hecho : tarea.hecho);
}
