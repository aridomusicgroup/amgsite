import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { crearTokenEnvio, leerTokenEnvio, slotDePista } from "@/lib/musico-envio";
import { asignacionDeMusico, asignacionAbierta } from "@/lib/musico-data";
import { canalesDeInstrumento } from "@/lib/musico-pistas";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * El lado del servidor del envío desde REAPER: sacar el código para mostrarlo en el
 * portal, y autenticar las dos rutas que usa el script (`/api/musico/envio/*`).
 * La parte pura (firma, vigencia, pista → canal) vive en `musico-envio.ts`.
 */

/** Todo lo que sale de aquí lleva un código o habla de él: que nada lo guarde. */
const SIN_CACHE = { "cache-control": "no-store" };
export const jsonEnvio = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: SIN_CACHE });

/**
 * El código de envío de esta asignación, para el portal. null si no hay secreto
 * configurado (el portal sigue funcionando, sólo que sin esa caja).
 */
export function codigoDeEnvio(musicoId: string, asignacionId: string): string | null {
  const secreto = process.env.MUSICO_SESSION_SECRET;
  if (!secreto) return null;
  try {
    return crearTokenEnvio(secreto, { musicoId, asignacionId }, Date.now());
  } catch {
    return null;
  }
}

export type Autenticado =
  | { ok: true; musicoId: string; asignacionId: string }
  | { ok: false; status: number; error: string };

/**
 * Quién manda esta petición, por su código en `Authorization: Bearer …` (nunca en la
 * URL: las URL quedan en bitácoras). Sólo dice quién es y de qué asignación; que
 * siga teniendo portal y que sea suya lo vuelve a comprobar `musico-subida.ts`.
 */
export async function autenticarEnvio(req: NextRequest): Promise<Autenticado> {
  // Una llave firmada no se adivina, pero esto es una ruta pública: el límite frena el abuso.
  if (!rateLimit(`muenvio:${clientIp(req)}`, 120, 10 * 60_000)) {
    return { ok: false, status: 429, error: "Demasiados intentos seguidos. Espera unos minutos." };
  }
  const secreto = process.env.MUSICO_SESSION_SECRET;
  if (!secreto) return { ok: false, status: 503, error: "El envío desde REAPER no está disponible por ahora." };

  const m = /^Bearer\s+(\S{1,600})$/.exec(req.headers.get("authorization") ?? "");
  if (!m) return { ok: false, status: 401, error: "Falta tu código. Cópialo de tu portal." };

  const r = leerTokenEnvio(secreto, m[1], Date.now());
  if (!r.ok) {
    return r.motivo === "vencido"
      ? { ok: false, status: 401, error: "Tu código venció. Copia uno nuevo desde tu portal." }
      : { ok: false, status: 401, error: "Ese código no es válido. Cópialo otra vez desde tu portal." };
  }
  return { ok: true, musicoId: r.datos.musicoId, asignacionId: r.datos.asignacionId };
}

export type PistaResuelta =
  | { ok: true; slot: number; canal: string }
  | { ok: false; status: number; error: string };

/**
 * A qué hueco del portal va una pista que manda el script, por su nombre en REAPER.
 * Si no se sabe, NO se adivina: se le dice que la suba desde el portal, donde él
 * elige el canal (adivinar cruzaría las dos charchetas sin que nadie se enterara).
 */
export async function resolverPistaDeEnvio(aut: { musicoId: string; asignacionId: string }, pista: unknown): Promise<PistaResuelta> {
  const asig = await asignacionDeMusico(aut.musicoId, aut.asignacionId);
  if (!asig) return { ok: false, status: 404, error: "Esa asignación no es tuya." };
  // Un código sigue vivo 48 h: si el proyecto se cerró mientras tanto, ya no recibe pistas.
  if (!(await asignacionAbierta(asig.id))) return { ok: false, status: 409, error: "Esa grabación ya no está abierta." };

  const canales = await canalesDeInstrumento(supabaseAdmin(), asig.instrumento);
  if (!canales) return { ok: false, status: 503, error: "No pude consultar los canales de tu instrumento. Intenta otra vez en un momento." };
  const nombre = String(pista ?? "").slice(0, 80);
  const r = slotDePista(nombre, asig.instrumento, canales);
  if (!r) {
    return { ok: false, status: 422, error: `No sé a qué pista del proyecto corresponde "${nombre}". Súbela desde tu portal.` };
  }
  return { ok: true, ...r };
}
