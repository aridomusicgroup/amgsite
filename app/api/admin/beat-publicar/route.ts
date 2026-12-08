import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { moduloPermitido } from "@/lib/supabase/auth-server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { encolarRender } from "@/lib/render-jobs";
import {
  activarBeatsConAudio, listarPorPublicar, publicarBeatDeProyecto, type ResultadoPublicar,
} from "@/lib/beat-publicar-server";
import { esBeatDeCanal } from "@/lib/beat-proyecto";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const LARGO_LINK = 300;

const noAutorizado = () => NextResponse.json({ error: "No autorizado" }, { status: 401 });

// ── GET: los beats para canal que todavía no están en la tienda ──
export async function GET() {
  if (!(await moduloPermitido("/admin/beats"))) return noAutorizado();
  try {
    const lista = await listarPorPublicar(supabaseAdmin());
    // Renderizar enciende REAPER en la compu del estudio: mismo permiso que en la sección REAPER.
    const puedeRenderizar = Boolean(await moduloPermitido("/admin/dev-logs"));
    return NextResponse.json({ ...lista, puedeRenderizar });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo leer la lista." }, { status: 500 });
  }
}

// ── POST: preparar (renderizar), publicar con el link, o revisar el audio ──
export async function POST(req: NextRequest) {
  const email = await moduloPermitido("/admin/beats");
  if (!email) return noAutorizado();
  const b = await req.json().catch(() => ({}));
  const sb = supabaseAdmin();

  if (b.accion === "audio") {
    const activados = await activarBeatsConAudio(sb);
    if (activados) revalidateTag("catalog", { expire: 0 });
    return NextResponse.json({ ok: true, activados });
  }

  const proyectoId = String(b.proyectoId || "").trim();
  if (!proyectoId) return NextResponse.json({ error: "Falta el proyecto." }, { status: 400 });

  if (b.accion === "preparar") return preparar(sb, proyectoId);

  if (b.accion === "publicar") {
    const link = String(b.link || "").trim();
    if (!link || link.length > LARGO_LINK) return NextResponse.json({ error: "Pega el link de BeatStars." }, { status: 400 });
    const r = await publicarBeatDeProyecto(sb, {
      proyectoId, link, bpm: b.bpm, key: b.key, genre: b.genre,
      sinArchivos: b.sinArchivos === true, confirmarLigar: b.confirmarLigar === true, actor: email,
    }).catch((e): ResultadoPublicar => ({ ok: false, status: 500, error: e instanceof Error ? e.message : "No se pudo publicar." }));
    if (!r.ok) return NextResponse.json({ error: r.error, faltan: r.faltan, yaEnTienda: r.yaEnTienda }, { status: r.status });
    revalidateTag("catalog", { expire: 0 });
    return NextResponse.json(r);
  }

  return NextResponse.json({ error: "Acción inválida." }, { status: 400 });
}

/** Encola entregables (MP3 + WAV) y stems del beat. */
async function preparar(sb: ReturnType<typeof supabaseAdmin>, proyectoId: string) {
  const email = await moduloPermitido("/admin/dev-logs");
  if (!email) return NextResponse.json({ error: "Sólo quien maneja REAPER puede lanzar renders." }, { status: 403 });

  const { data: p } = await sb.from("proyectos").select("clase, tipo, reaper_creado").eq("id", proyectoId).maybeSingle();
  if (!p || !esBeatDeCanal(p)) return NextResponse.json({ error: "Ese proyecto no es un beat para canal." }, { status: 404 });
  if (!p.reaper_creado) {
    return NextResponse.json({ error: "Su proyecto de REAPER todavía no se crea. Espera un par de minutos." }, { status: 409 });
  }

  const resultados = [
    await encolarRender(proyectoId, null, "entregables", email),
    await encolarRender(proyectoId, null, "stems", email),
  ];
  const errores = resultados.flatMap((r) => (r.ok ? [] : [r.error]));
  if (errores.length === resultados.length) return NextResponse.json({ error: errores[0] }, { status: 409 });
  return NextResponse.json({ ok: true });
}
