import { NextRequest, NextResponse } from "next/server";
import { getMusicoId } from "@/lib/musico-auth";
import { confirmarSubidaMusico } from "@/lib/musico-subida";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Registra lo que el músico acaba de subir a Drive desde los botones del portal y
 * avisa al equipo. Toda la lógica vive en `lib/musico-subida.ts` (la comparte con el
 * script de REAPER); aquí sólo queda saber quién es por su cookie.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const musicoId = await getMusicoId();
  if (!musicoId) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await ctx.params;
  const r = await confirmarSubidaMusico({
    musicoId,
    asignacionId: id,
    body: await req.json().catch(() => ({})),
  });
  return NextResponse.json(r.body, { status: r.status });
}
