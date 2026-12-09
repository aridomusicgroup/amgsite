import { NextRequest, NextResponse } from "next/server";
import { moduloPermitido } from "@/lib/supabase/auth-server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { unidadLista } from "@/lib/entrega";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * ¿Esto ya está listo para entregar?
 *
 * Es la MISMA regla que abre el cuadro de entrega al palomear "Aprobada" en
 * Producción (`unidadLista`): proyecto de cliente, "Aprobada" hecha, sólo falta
 * "Subir a Drive" y no hay otro render corriendo.
 *
 * Lo consulta el botón "Entregables" de REAPER para ofrecer la entrega completa
 * (entregables → stems → aviso) en vez del render suelto. Sólo lee: no encola nada.
 *
 * Mismo permiso que lanzar un render, porque lo que ofrece enciende REAPER.
 */
export async function GET(req: NextRequest) {
  if (!(await moduloPermitido("/admin/dev-logs"))) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const proyectoId = req.nextUrl.searchParams.get("proyectoId") ?? "";
  const tareaId = req.nextUrl.searchParams.get("tareaId") || null;
  if (!proyectoId) return NextResponse.json({ error: "Falta el proyecto." }, { status: 400 });

  try {
    const e = await unidadLista(supabaseAdmin(), proyectoId, tareaId);
    return NextResponse.json({ lista: Boolean(e), titulo: e?.titulo ?? null });
  } catch (err) {
    console.error("entrega-lista:", err);
    return NextResponse.json({ error: "No se pudo revisar la entrega." }, { status: 500 });
  }
}
