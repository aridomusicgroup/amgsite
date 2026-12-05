import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * El envío de pistas DESDE REAPER (script "ARIDO - Exportar y enviar"): el código
 * que le da al músico permiso de subir a UNA asignación, y a qué canal va cada pista.
 *
 * Módulo puro (sólo `node:crypto`): lo usan las rutas y `npm test`.
 *
 * El código se muestra en el portal /musico, donde el músico ya tiene sesión, y lo
 * pega una vez en el script. Es sin estado (no hay tabla): lleva adentro a quién le
 * toca y hasta cuándo, firmado. Por eso no hace falta un zip distinto por músico ni
 * correr SQL, y por eso lo único que lo detiene es su vigencia (48 h) y que el portal
 * del músico siga prendido (las rutas lo revisan en cada petición).
 *
 * Qué permite y qué no: sólo abrir subidas de WAV y registrar las que se hicieron, de
 * ESA asignación. No lee nada, no ve al cliente, no toca otras asignaciones.
 */

/** Cuánto vale un código: lo que dura una sesión de grabación, sin dejar un permiso abierto semanas. */
export const TTL_ENVIO_MS = 48 * 60 * 60 * 1000;
/** Tope de vigencia que se acepta al leer: un código con más que esto no lo hizo este código. */
export const MAX_TTL_ENVIO_MS = 7 * 24 * 60 * 60 * 1000;

/** Las pistas por instrumento que acepta el portal (mismo tope que `subida-confirmada`). */
export const MAX_PISTAS_ENVIO = 4;

const VERSION = "e1";
/**
 * Separación de dominio. La cookie y el enlace de login del portal (`musico-auth.ts`)
 * se firman con el MISMO secreto; si el código de envío se firmara igual, uno podría
 * pasar por el otro. Aquí la llave sale de derivar el secreto con este texto.
 */
const DOMINIO = "arido-musico-envio-v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface DatosEnvio {
  asignacionId: string;
  musicoId: string;
}

export type LecturaToken =
  | { ok: true; datos: DatosEnvio; expiraMs: number }
  | { ok: false; motivo: "formato" | "firma" | "vigencia" | "vencido" };

function llave(secreto: string): Buffer {
  return createHmac("sha256", secreto).update(DOMINIO).digest();
}

function firmar(secreto: string, payload: string): string {
  return createHmac("sha256", llave(secreto)).update(payload).digest("base64url");
}

/** `e1.<payload en base64url>.<firma>`; el payload es `asignacion|músico|expira(ms)`. */
export function crearTokenEnvio(secreto: string, d: DatosEnvio, ahora: number, ttlMs = TTL_ENVIO_MS): string {
  if (!secreto) throw new Error("falta el secreto para firmar el código de envío");
  if (!UUID.test(d.asignacionId) || !UUID.test(d.musicoId)) throw new Error("id de asignación o de músico no válido");
  const payload = `${d.asignacionId}|${d.musicoId}|${Math.floor(ahora + ttlMs)}`;
  return `${VERSION}.${Buffer.from(payload).toString("base64url")}.${firmar(secreto, payload)}`;
}

/** Lee y valida un código. La firma se comprueba ANTES de fiarse de nada del payload. */
export function leerTokenEnvio(secreto: string, token: unknown, ahora: number): LecturaToken {
  if (typeof token !== "string" || !secreto) return { ok: false, motivo: "formato" };
  const partes = token.split(".");
  if (partes.length !== 3 || partes[0] !== VERSION || !partes[1] || !partes[2]) return { ok: false, motivo: "formato" };

  const payload = Buffer.from(partes[1], "base64url").toString("utf8");
  const esperada = Buffer.from(firmar(secreto, payload));
  const recibida = Buffer.from(partes[2]);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return { ok: false, motivo: "firma" };

  const [asignacionId, musicoId, expStr, ...resto] = payload.split("|");
  const expiraMs = Number(expStr);
  if (resto.length || !UUID.test(asignacionId ?? "") || !UUID.test(musicoId ?? "") || !Number.isFinite(expiraMs)) {
    return { ok: false, motivo: "formato" };
  }
  if (expiraMs - ahora > MAX_TTL_ENVIO_MS) return { ok: false, motivo: "vigencia" };
  if (ahora >= expiraMs) return { ok: false, motivo: "vencido" };
  return { ok: true, datos: { asignacionId, musicoId }, expiraMs };
}

/**
 * Sin acentos, sin lo que Windows no admite en un nombre, espacios juntos y en
 * mayúsculas. Es la MISMA limpieza que `soloAscii` de reaper-sync (proyecto-musico.js),
 * que es quien nombra las pistas: si una cambia, la otra y sus pruebas cambian juntas.
 */
const norm = (s: unknown): string =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .replace(/[\\/:*?"<>|¿¡]/g, "")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();

/**
 * A qué hueco del portal va una pista exportada, por su NOMBRE en REAPER.
 *
 * El proyecto las nombra `<INSTRUMENTO> <canal|número>` ("CHARCHETAS L", "TROMBON 2"):
 *   - con canales fijos (charchetas L/R) el hueco es la posición de ese canal;
 *   - sin canales, el número de la pista (1 a 4) menos uno; sin número, la primera.
 * Una pista de otro instrumento, o que el músico inventó, devuelve null: no se sube
 * sola (se le dice que la suba desde el portal), porque adivinar el hueco cruzaría voces.
 */
export function slotDePista(
  nombrePista: string,
  instrumento: string,
  canales: readonly string[],
): { slot: number; canal: string } | null {
  const inst = norm(instrumento);
  const pista = norm(nombrePista);
  if (!inst || !pista) return null;
  if (pista !== inst && !pista.startsWith(`${inst} `)) return null;
  const resto = pista.slice(inst.length).trim();

  const fijos = (canales ?? []).map((c) => String(c).trim()).filter(Boolean);
  if (fijos.length) {
    const i = fijos.findIndex((c) => norm(c) === resto);
    return i >= 0 ? { slot: i, canal: fijos[i] } : null;
  }

  if (resto === "") return { slot: 0, canal: "Pista 1" };
  if (!/^[1-9]$/.test(resto)) return null;
  const n = Number(resto);
  return n <= MAX_PISTAS_ENVIO ? { slot: n - 1, canal: `Pista ${n}` } : null;
}
