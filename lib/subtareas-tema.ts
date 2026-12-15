// Los pasos de un tema de EP/álbum (sus subtareas), vistos desde fuera de la
// ventana de la tarea: el tablero, la página del proyecto y Hoy. Módulo PURO,
// probado en subtareas-tema.test.mjs.

export interface PasoLite {
  id: string;
  titulo: string;
  hecho: boolean;
  /** Día en que se hace (YYYY-MM-DD) o null. */
  fecha?: string | null;
  responsable?: string | null;
}

/** El siguiente paso que falta, en el orden del tema (null si ya están todos). */
export function siguientePaso<T extends PasoLite>(pasos: readonly T[]): T | null {
  return pasos.find((p) => !p.hecho) ?? null;
}

/**
 * El día más cercano de lo que falta en el tema: lo que el tablero enseña en el
 * renglón de la canción, para no tener que abrirla para saber si va atrasada.
 */
export function proximaFecha(pasos: readonly PasoLite[]): string | null {
  const fechas = pasos.filter((p) => !p.hecho && p.fecha).map((p) => p.fecha as string).sort();
  return fechas[0] ?? null;
}

export type TonoFecha = "pasada" | "hoy" | "normal";

/** Cómo se pinta el día de un paso: rojo si ya pasó y no se hizo, ámbar si es hoy. */
export function tonoFecha(fecha: string | null | undefined, hecho: boolean, hoy: string): TonoFecha | null {
  if (!fecha) return null;
  if (hecho) return "normal";
  if (fecha < hoy) return "pasada";
  if (fecha === hoy) return "hoy";
  return "normal";
}

/** "" o basura → null; "2026-12-15" → igual. Para lo que llega a la API. */
export function fechaValida(v: unknown): string | null | undefined {
  if (v === null || v === "") return null;
  if (typeof v !== "string") return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const d = new Date(v + "T12:00:00Z");
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? undefined : v;
}
