import { NextRequest, NextResponse } from "next/server";
import { getFullAdminEmail } from "@/lib/supabase/auth-server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Normaliza instrumentos: acepta array o texto ("tololoche, bajo") → string[] limpio. */
function parseInstrumentos(v: unknown): string[] {
  const arr = Array.isArray(v) ? v : String(v || "").split(/[\n,;]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of arr) {
    const s = String(x || "").trim();
    if (s && !seen.has(s.toLowerCase())) { seen.add(s.toLowerCase()); out.push(s); }
  }
  return out;
}

// `portal_activo` es columna nueva: si la migración del portal aún no corre,
// pedirla haría fallar la consulta entera y dejaría la sección vacía.
const SEL = "id, nombre, instrumentos, tarifa, telefono, email, activo, nota, portal_activo";
const SEL_VIEJO = "id, nombre, instrumentos, tarifa, telefono, email, activo, nota";
// `titular` también es nueva (supabase-musicos-titular.sql).
const SEL_TIT = `${SEL}, titular`;
// Y `grabado_por` (supabase-musico-grabado-por.sql): a Charly lo graba Diego.
const SEL_GRAB = `${SEL_TIT}, grabado_por`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── GET: catálogo de músicos (todos; el cliente filtra activos si quiere) ──
export async function GET() {
  if (!(await getFullAdminEmail())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const sb = supabaseAdmin();
  const consulta = (cols: string) => sb.from("musicos").select(cols).order("nombre", { ascending: true });
  let { data, error } = await consulta(SEL_GRAB);
  if (error) ({ data, error } = await consulta(SEL_TIT));
  if (error) ({ data, error } = await consulta(SEL));
  if (error) ({ data, error } = await consulta(SEL_VIEJO));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ musicos: data ?? [] });
}

// ── POST: agrega un músico ──
export async function POST(req: NextRequest) {
  if (!(await getFullAdminEmail())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const nombre = String(b.nombre || "").trim();
  if (!nombre) return NextResponse.json({ error: "El nombre es obligatorio." }, { status: 400 });

  const sb = supabaseAdmin();
  const { data, error } = await sb.from("musicos").insert({
    nombre,
    instrumentos: parseInstrumentos(b.instrumentos),
    tarifa: Number(b.tarifa) || 0,
    telefono: (b.telefono || "").trim() || null,
    email: (b.email || "").trim().toLowerCase() || null,
    nota: (b.nota || "").trim() || null,
    activo: b.activo === undefined ? true : Boolean(b.activo),
  }).select(SEL).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, musico: data });
}

// ── PATCH: edita un músico ──
export async function PATCH(req: NextRequest) {
  if (!(await getFullAdminEmail())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const id = String(b.id || "").trim();
  if (!id) return NextResponse.json({ error: "Falta el id." }, { status: 400 });

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if ("nombre" in b) { const n = String(b.nombre || "").trim(); if (!n) return NextResponse.json({ error: "Nombre inválido." }, { status: 400 }); patch.nombre = n; }
  if ("instrumentos" in b) patch.instrumentos = parseInstrumentos(b.instrumentos);
  if (b.tarifa !== undefined) patch.tarifa = Number(b.tarifa) || 0;
  if ("telefono" in b) patch.telefono = b.telefono ? String(b.telefono).trim() : null;
  if ("email" in b) patch.email = b.email ? String(b.email).trim().toLowerCase() : null;
  if ("nota" in b) patch.nota = b.nota ? String(b.nota).trim() : null;
  if ("activo" in b) patch.activo = Boolean(b.activo);
  if ("portal_activo" in b) patch.portal_activo = Boolean(b.portal_activo);
  if ("titular" in b) patch.titular = Boolean(b.titular);

  const sb = supabaseAdmin();

  // Quién lo graba: otro músico activo, nunca él mismo, y sin cadenas (quien
  // graba a otros no puede estar a su vez "grabado"): la asignación automática
  // sólo baja un nivel y el portal del grabador tiene que poder subir.
  if ("grabado_por" in b) {
    const g = b.grabado_por ? String(b.grabado_por).trim() : null;
    if (g) {
      if (!UUID.test(g) || g === id) return NextResponse.json({ error: "Elige a otro músico." }, { status: 400 });
      const { data: gm } = await sb.from("musicos").select("nombre, activo, grabado_por").eq("id", g).maybeSingle();
      if (!gm || !gm.activo) return NextResponse.json({ error: "Ese músico ya no está activo." }, { status: 409 });
      if (gm.grabado_por) return NextResponse.json({ error: `A ${gm.nombre} también lo graba alguien: elige a quien graba de verdad.` }, { status: 409 });
      const { count } = await sb.from("musicos").select("id", { count: "exact", head: true }).eq("grabado_por", id);
      if (count) return NextResponse.json({ error: "Este músico graba a otros: no puede estar grabado por alguien más." }, { status: 409 });
    }
    patch.grabado_por = g;
  }

  const guardar = (cols: string) => sb.from("musicos").update(patch).eq("id", id).select(cols).single();
  let { data, error } = await guardar(SEL_GRAB);
  if (error && !("grabado_por" in patch)) ({ data, error } = await guardar(SEL_TIT));
  if (error && !("titular" in patch)) ({ data, error } = await guardar(SEL));
  if (error && !("portal_activo" in patch) && !("titular" in patch)) ({ data, error } = await guardar(SEL_VIEJO));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Un solo titular por instrumento: si hubiera dos, la venta automática no
  // sabría a cuál poner y no pondría a nadie.
  if (patch.titular === true) {
    const suyos = (((data as { instrumentos?: string[] } | null)?.instrumentos) ?? []).map((i) => i.toLowerCase());
    const { data: otros } = await sb.from("musicos").select("id, instrumentos").eq("titular", true).neq("id", id);
    const choca = (otros ?? []).filter((o) => ((o.instrumentos as string[] | null) ?? []).some((i) => suyos.includes(i.toLowerCase())));
    if (choca.length) await sb.from("musicos").update({ titular: false }).in("id", choca.map((o) => o.id));
  }
  return NextResponse.json({ ok: true, musico: data });
}

// ── DELETE: quita un músico ──
export async function DELETE(req: NextRequest) {
  if (!(await getFullAdminEmail())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const id = String((await req.json().catch(() => ({}))).id || new URL(req.url).searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "Falta el id." }, { status: 400 });
  const sb = supabaseAdmin();
  const { error } = await sb.from("musicos").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
