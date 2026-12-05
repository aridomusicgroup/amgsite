import { NextRequest, NextResponse } from "next/server";
import { getMusicoId } from "@/lib/musico-auth";
import { abrirSubidaMusico } from "@/lib/musico-subida";
import { origenDeSubida } from "@/lib/subida-servidor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Abre la subida de UN archivo del músico a la carpeta MUSICOS de su proyecto, desde
 * los botones del portal. Toda la lógica vive en `lib/musico-subida.ts` (la comparte
 * con el script de REAPER); aquí sólo queda saber quién es por su cookie.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const musicoId = await getMusicoId();
  if (!musicoId) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await ctx.params;
  const r = await abrirSubidaMusico({
    musicoId,
    asignacionId: id,
    body: await req.json().catch(() => ({})),
    origin: origenDeSubida(req),
  });
  return NextResponse.json(r.body, { status: r.status });
}
