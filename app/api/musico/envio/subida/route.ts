import { NextRequest } from "next/server";
import { DOMAINS } from "@/lib/site";
import { abrirSubidaMusico } from "@/lib/musico-subida";
import { autenticarEnvio, resolverPistaDeEnvio, jsonEnvio } from "@/lib/musico-envio-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Paso 1 del envío desde REAPER: el script pide abrir la subida de UNA pista.
 *
 * Entra con el código del portal (`Authorization: Bearer`), no con la cookie. Hace lo
 * mismo que `/api/musico/asignacion/[id]/subida` —es la misma función— con dos
 * diferencias: el hueco (`slot`) y la etiqueta del canal los decide el SERVIDOR por el
 * nombre de la pista, y sólo se aceptan WAV de pista, nunca previos.
 *
 * Body: { pista: "TROMBON 1", nombre: "TROMBON 1.wav", bytes: 12345678 }
 * Responde: { uploadUrl, slot } — el script manda el archivo a esa URL con un PUT.
 */
export async function POST(req: NextRequest) {
  const aut = await autenticarEnvio(req);
  if (!aut.ok) return jsonEnvio({ error: aut.error }, aut.status);

  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const pista = await resolverPistaDeEnvio(aut, b.pista);
  if (!pista.ok) return jsonEnvio({ error: pista.error }, pista.status);

  const r = await abrirSubidaMusico({
    musicoId: aut.musicoId,
    asignacionId: aut.asignacionId,
    // El navegador no interviene: no hay CORS que cuidar, se declara el dominio principal.
    origin: DOMAINS.main,
    body: { clase: "stem", nombre: b.nombre, bytes: b.bytes, mime: "audio/wav", canal: pista.canal },
  });
  return jsonEnvio(r.status === 200 ? { uploadUrl: r.body.uploadUrl, slot: pista.slot } : r.body, r.status);
}
