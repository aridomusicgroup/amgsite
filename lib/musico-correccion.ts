/**
 * Correcciones que se le piden a un músico externo sobre una pista ya grabada.
 *
 * Lo único que se guarda es si la corrección sigue abierta, se aprobó o se
 * canceló. Por dónde va (pedida → recibida → en REAPER) se CALCULA de sus
 * archivos: así no puede quedarse diciendo "recibida" si quitó la toma.
 *
 * Módulo puro, sin imports: lo usan el servidor, el navegador y `npm test`.
 */

export type EstadoCorreccion = "abierta" | "aprobada" | "cancelada";
export type AvanceCorreccion = "pedida" | "recibida" | "en_reaper";

export interface Correccion {
  id: string;
  asignacionId: string;
  tareaId: string | null;
  /** Ronda de revisión del proyecto; 0 si se pidió fuera de revisión. */
  ronda: number;
  /** Qué pistas se piden (índice de canal). Vacío = cualquiera. */
  huecos: number[];
  texto: string;
  fechaLimite: string | null;
  estado: EstadoCorreccion;
  /** Desde cuándo cuenta una toma nueva. Se renueva al "pedir otra vez". */
  pedidaAt: string;
  /** Cuántas veces se ha pedido en esta misma corrección. */
  intento: number;
}

export interface ArchivoDeCorreccion {
  clase: string;
  slot: number;
  subido_at: string;
  importado_at: string | null;
}

export const MAX_HUECOS = 4;
export const MAX_TEXTO_CORRECCION = 1000;

export function avanceDeCorreccion(
  c: { pedidaAt: string; huecos: readonly number[] },
  archivos: readonly ArchivoDeCorreccion[],
): AvanceCorreccion {
  const desde = Date.parse(c.pedidaAt);
  const nuevas = archivos.filter((a) => a.clase === "stem" && Date.parse(a.subido_at) >= desde);
  const completas = c.huecos.length
    ? c.huecos.every((h) => nuevas.some((a) => a.slot === h))
    : nuevas.length > 0;
  if (!completas) return "pedida";
  const pedidas = c.huecos.length ? nuevas.filter((a) => c.huecos.includes(a.slot)) : nuevas;
  return pedidas.every((a) => a.importado_at) ? "en_reaper" : "recibida";
}

export const nombreDeHueco = (slot: number, canales: readonly string[]): string =>
  canales[slot] ?? `Pista ${slot + 1}`;

/** Los huecos que llegan del navegador: enteros en rango, sin repetir y en orden. */
export function huecosValidos(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  const n = v.map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x < MAX_HUECOS);
  return [...new Set(n)].sort((a, b) => a - b);
}

export const tituloDeRonda = (ronda: number): string => (ronda > 0 ? `Revisión ${ronda}` : "Corrección");
