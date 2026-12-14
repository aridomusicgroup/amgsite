import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/supabase/auth-server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { claveValida, esTablaFaltante, posponerValido, sumarDias } from "@/lib/radar";
import { hoyEnMexico } from "@/lib/operacion";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Posponer (o regresar) un aviso del radar de la pantalla Hoy.
 *
 * El dueño SIEMPRE sale de la sesión, nunca del cuerpo: posponer es "hoy no lo
 * veo YO", y nadie debería poder esconderle avisos a otro.
 */

const SIN_TABLA = "Falta correr supabase-radar-pospuestos.sql en Supabase.";

/** El cuerpo como objeto; JSON inválido, `null` o un arreglo cuentan como vacío. */
async function cuerpo(req: NextRequest): Promise<Record<string, unknown>> {
  const b: unknown = await req.json().catch(() => null);
  return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
}

export async function POST(req: NextRequest) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const b = await cuerpo(req);
  if (!claveValida(b.clave)) return NextResponse.json({ error: "Aviso no válido." }, { status: 400 });
  if (!posponerValido(b.dias)) return NextResponse.json({ error: "Sólo se puede posponer 3 o 7 días." }, { status: 400 });

  const hasta = sumarDias(hoyEnMexico(), b.dias);
  const { error } = await supabaseAdmin()
    .from("radar_pospuestos")
    .upsert({ email: s.email, clave: b.clave, hasta, created_at: new Date().toISOString() }, { onConflict: "email,clave" });
  if (error) {
    console.error("radar: no se pudo posponer:", error.message);
    return NextResponse.json({ error: esTablaFaltante(error) ? SIN_TABLA : "No se pudo posponer." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, hasta });
}

/** Deshacer: el aviso vuelve hoy mismo. */
export async function DELETE(req: NextRequest) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const b = await cuerpo(req);
  if (!claveValida(b.clave)) return NextResponse.json({ error: "Aviso no válido." }, { status: 400 });

  const { error } = await supabaseAdmin().from("radar_pospuestos").delete().eq("email", s.email).eq("clave", b.clave);
  if (error) {
    console.error("radar: no se pudo regresar el aviso:", error.message);
    return NextResponse.json({ error: esTablaFaltante(error) ? SIN_TABLA : "No se pudo regresar el aviso." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
