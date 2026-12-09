import { NextRequest, NextResponse } from "next/server";
import { getProduccionEmail } from "@/lib/supabase/auth-server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { avisarProyectoCreado } from "@/lib/proyecto-aviso";

export const dynamic = "force-dynamic";

const MENSAJE: Record<string, { status: number; error: string }> = {
  no_aplica: { status: 400, error: "Este proyecto no está en el panel del cliente (o ya terminó): no hay a quién avisarle." },
  sin_correo: { status: 400, error: "El cliente no tiene correo registrado." },
  sin_sql: { status: 503, error: "Falta correr supabase-detalles-cliente.sql en Supabase." },
  error: { status: 502, error: "No se pudo mandar el correo. Revisa que Resend esté configurado." },
};

/**
 * Manda (o reenvía) el correo de "ya creamos tu proyecto, agrega tus detalles".
 *
 * Al crear el proyecto sale solo; esto es para los que ya existían antes de que
 * hubiera correo, y para cuando el automático no llegó. Siempre fuerza el envío:
 * quien aprieta el botón ya decidió que quiere mandarlo otra vez.
 */
export async function POST(req: NextRequest) {
  const email = await getProduccionEmail();
  if (!email) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const id = String(b.id || "").trim();
  if (!id) return NextResponse.json({ error: "Falta el id del proyecto." }, { status: 400 });

  const r = await avisarProyectoCreado(supabaseAdmin(), id, { forzar: true, actor: email });
  if (r === "enviado") return NextResponse.json({ ok: true });
  const m = MENSAJE[r] ?? MENSAJE.error;
  return NextResponse.json({ error: m.error }, { status: m.status });
}
