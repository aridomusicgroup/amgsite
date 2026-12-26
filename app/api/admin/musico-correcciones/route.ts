import { NextRequest, NextResponse } from "next/server";
import { getProduccionEmail } from "@/lib/supabase/auth-server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { registrarActividad } from "@/lib/actividad";
import { makeTokenMusico } from "@/lib/musico-auth";
import { correccionMusicoEmail } from "@/lib/emails";
import { DOMAINS } from "@/lib/site";
import { efectosDeTareaCompletada } from "@/lib/tarea-completar";
import {
  avanceDeCorreccion, huecosValidos, nombreDeHueco, MAX_HUECOS, MAX_TEXTO_CORRECCION,
  type ArchivoDeCorreccion,
} from "@/lib/musico-correccion";
import { COLS_CORRECCION, correccionDeFila } from "@/lib/musico-correccion-server";
import { REMITENTE } from "@/lib/correo-marca";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Pedirle a un músico externo un cambio en lo que ya grabó.
 *
 * Igual que asignarlo: lo puede hacer todo el equipo de producción. No lleva
 * dinero — entra en la ronda de revisión del proyecto.
 */

type Fila = Record<string, unknown>;
const norm = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
const SIN_TABLA = "Falta correr supabase-musico-correcciones.sql en Supabase.";

// ── GET: a quién se le puede pedir, y cómo va lo pedido ──
export async function GET(req: NextRequest) {
  if (!(await getProduccionEmail())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const proyectoId = new URL(req.url).searchParams.get("proyecto_id");
  if (!proyectoId) return NextResponse.json({ error: "Falta el proyecto." }, { status: 400 });

  const sb = supabaseAdmin();
  const { data: asigs, error } = await sb
    .from("musico_asignaciones")
    .select("id, musico_id, tarea_id, instrumento, musicos(nombre, email, portal_activo, grabado_por)")
    .eq("proyecto_id", proyectoId)
    .order("creado_at", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!asigs?.length) return NextResponse.json({ opciones: [] });

  const ids = asigs.map((a) => a.id as string);
  const tareaIds = asigs.map((a) => a.tarea_id as string | null).filter(Boolean) as string[];
  const [archivos, correcciones, canales, temas] = await Promise.all([
    sb.from("musico_archivos").select("asignacion_id, clase, slot, subido_at, importado_at, retirar_at").in("asignacion_id", ids),
    sb.from("musico_correcciones").select(COLS_CORRECCION).in("asignacion_id", ids).eq("estado", "abierta"),
    sb.from("instrumento_pistas").select("instrumento, canales"),
    tareaIds.length
      ? sb.from("proyecto_tareas").select("id, titulo, es_cancion").in("id", tareaIds)
      : Promise.resolve({ data: [] as Fila[] }),
  ]);
  if (correcciones.error) return NextResponse.json({ opciones: [], aviso: SIN_TABLA });

  // Quien es grabado por otro (Charly) no sube nada: la corrección va en la
  // asignación de quien lo graba, y se dice de quién es.
  const quien = (a: Fila) => a.musicos as { nombre: string; email: string | null; portal_activo: boolean | null; grabado_por: string | null } | null;
  const grabados = asigs.filter((a) => quien(a)?.grabado_por
    && asigs.some((b) => b.musico_id === quien(a)?.grabado_por && b.tarea_id === a.tarea_id));

  const opciones = asigs.filter((a) => !grabados.includes(a)).map((a) => {
    const m = quien(a);
    const suyos = ((archivos.data ?? []) as Fila[])
      .filter((f) => f.asignacion_id === a.id && !f.retirar_at) as unknown as ArchivoDeCorreccion[];
    const fila = (canales.data ?? []).find((c) => norm(String(c.instrumento)) === norm(String(a.instrumento)));
    const nombres = String(fila?.canales ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    const usados = suyos.filter((f) => f.clase === "stem").reduce((n, f) => Math.max(n, f.slot + 1), 0);
    const total = Math.min(MAX_HUECOS, Math.max(1, nombres.length, usados));
    const cruda = ((correcciones.data ?? []) as Fila[]).find((c) => c.asignacion_id === a.id);
    const correccion = cruda ? correccionDeFila(cruda) : null;
    const tema = (temas.data ?? []).find((t) => t.id === a.tarea_id);
    return {
      asignacionId: a.id as string,
      musico: m?.nombre ?? "—",
      instrumento: a.instrumento as string,
      cancion: tema?.es_cancion ? String(tema.titulo) : null,
      deQuien: grabados
        .filter((g) => quien(g)?.grabado_por === a.musico_id && g.tarea_id === a.tarea_id)
        .map((g) => quien(g)?.nombre ?? ""),
      pistas: Array.from({ length: total }, (_, i) => nombreDeHueco(i, nombres)),
      portal: Boolean(m?.portal_activo),
      correo: Boolean(String(m?.email ?? "").trim()),
      correccion: correccion ? { ...correccion, avance: avanceDeCorreccion(correccion, suyos) } : null,
    };
  });

  return NextResponse.json({ opciones });
}

// ── POST: pedir la corrección (o pedirla otra vez) ──
export async function POST(req: NextRequest) {
  const actor = await getProduccionEmail();
  if (!actor) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const asignacionId = String(b.asignacion_id || "").trim();
  const texto = String(b.texto || "").trim().slice(0, MAX_TEXTO_CORRECCION);
  const huecos = huecosValidos(b.huecos);
  const fechaLimite = /^\d{4}-\d{2}-\d{2}$/.test(String(b.fecha || "")) ? String(b.fecha) : null;
  let tareaId = b.tarea_id ? String(b.tarea_id).trim() : null;
  if (!asignacionId) return NextResponse.json({ error: "Falta el músico." }, { status: 400 });
  if (!texto) return NextResponse.json({ error: "Escribe qué hay que cambiar." }, { status: 400 });

  const sb = supabaseAdmin();
  const { data: a } = await sb.from("musico_asignaciones")
    .select("id, musico_id, proyecto_id, tarea_id, instrumento, musicos(nombre, email, activo, portal_activo)")
    .eq("id", asignacionId).maybeSingle();
  if (!a) return NextResponse.json({ error: "Esa asignación ya no existe." }, { status: 404 });
  const m = a.musicos as unknown as { nombre: string; email: string | null; activo: boolean; portal_activo: boolean | null } | null;
  if (!m?.activo || !m.portal_activo) {
    return NextResponse.json({ error: `${m?.nombre ?? "Ese músico"} no tiene el portal prendido (Ajustes → Músicos).` }, { status: 409 });
  }

  const proyectoId = a.proyecto_id as string;
  const { data: proy } = await sb.from("proyectos").select("titulo, estado, revision_actual").eq("id", proyectoId).maybeSingle();
  if (!proy) return NextResponse.json({ error: "El proyecto ya no existe." }, { status: 404 });
  if (["cerrado", "cancelado"].includes(String(proy.estado))) {
    return NextResponse.json({ error: "El proyecto está cerrado: el músico no lo vería en su portal." }, { status: 409 });
  }
  const ronda = proy.estado === "revision" ? Number(proy.revision_actual) || 0 : 0;

  const previa = await sb.from("musico_correcciones").select("id, intento, tarea_id")
    .eq("asignacion_id", asignacionId).eq("estado", "abierta").maybeSingle();
  if (previa.error) return NextResponse.json({ error: SIN_TABLA }, { status: 500 });

  // El id de la tarea viene del navegador: tiene que ser de este proyecto.
  if (tareaId) {
    const { data: t } = await sb.from("proyecto_tareas").select("proyecto_id, titulo, es_cancion").eq("id", tareaId).maybeSingle();
    if (t?.proyecto_id !== proyectoId) return NextResponse.json({ error: "Esa tarea no es de este proyecto." }, { status: 400 });
    // Un tema o la "Grabar X" no son la tarea del cambio: aprobar la cerraría.
    if (t.es_cancion || /^grabar\s/i.test(String(t.titulo))) tareaId = null;
  }
  tareaId = tareaId ?? (previa.data?.tarea_id as string | null) ?? null;

  // Sin tarea de origen se crea una: el cambio tiene que verse en el tablero.
  let tareaNueva: string | null = null;
  if (!tareaId) {
    const { data: ult } = await sb.from("proyecto_tareas").select("orden").eq("proyecto_id", proyectoId)
      .order("orden", { ascending: false }).limit(1);
    const { data: ins, error } = await sb.from("proyecto_tareas").insert({
      proyecto_id: proyectoId, titulo: `Corrección ${a.instrumento} · ${m.nombre}`, notas: texto,
      fecha: fechaLimite, hecho: false, orden: (Number(ult?.[0]?.orden) || 0) + 1, revision: ronda,
      visible_cliente: false,
    }).select("id").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    tareaId = tareaNueva = ins.id as string;
  }

  const campos = {
    tarea_id: tareaId, ronda, huecos, texto, fecha_limite: fechaLimite,
    pedida_at: new Date().toISOString(), pedida_por: actor,
  };
  const { error } = previa.data
    ? await sb.from("musico_correcciones").update({ ...campos, intento: (Number(previa.data.intento) || 1) + 1 }).eq("id", previa.data.id)
    : await sb.from("musico_correcciones").insert({ ...campos, asignacion_id: asignacionId });
  if (error) {
    if (tareaNueva) await sb.from("proyecto_tareas").delete().eq("id", tareaNueva);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await registrarActividad(sb, {
    tipo: "musico_asignado",
    titulo: `${previa.data ? "Se le volvió a pedir" : "Se le pidió"} a ${m.nombre} una corrección de ${a.instrumento}`,
    actor, proyecto_id: proyectoId, tarea_id: tareaId,
    meta: { musico: m.nombre, instrumento: a.instrumento, ronda },
  });

  const { data: cancion } = a.tarea_id
    ? await sb.from("proyecto_tareas").select("titulo, es_cancion").eq("id", a.tarea_id as string).maybeSingle()
    : { data: null };
  const { data: mapa } = await sb.from("instrumento_pistas").select("instrumento, canales");
  const canales = String((mapa ?? []).find((c) => norm(String(c.instrumento)) === norm(String(a.instrumento)))?.canales ?? "")
    .split(",").map((x) => x.trim()).filter(Boolean);
  const avisado = await enviar(String(m.email ?? "").trim(), {
    nombre: m.nombre,
    cancion: cancion?.es_cancion ? `${proy.titulo} · ${cancion.titulo}` : String(proy.titulo),
    instrumento: String(a.instrumento),
    ronda,
    texto,
    pistas: huecos.length ? huecos.map((h) => nombreDeHueco(h, canales)).join(", ") : null,
    fechaLimite,
    otraVez: Boolean(previa.data),
    // Dominio FIJO: este enlace es la llave del portal.
    enlace: `${DOMAINS.main}/musico/entrar?token=${makeTokenMusico(a.musico_id as string, 60 * 24 * 7)}`,
  });

  return NextResponse.json({ ok: true, avisado });
}

// ── PATCH: aprobar o cancelar ──
export async function PATCH(req: NextRequest) {
  const actor = await getProduccionEmail();
  if (!actor) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const id = String(b.id || "").trim();
  const accion = String(b.accion || "");
  if (!id || (accion !== "aprobar" && accion !== "cancelar")) {
    return NextResponse.json({ error: "Falta qué hacer." }, { status: 400 });
  }

  const sb = supabaseAdmin();
  const { data: cerrada, error } = await sb.from("musico_correcciones")
    .update({ estado: accion === "aprobar" ? "aprobada" : "cancelada", cerrada_at: new Date().toISOString() })
    .eq("id", id).eq("estado", "abierta")
    .select("tarea_id").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!cerrada) return NextResponse.json({ error: "Esa corrección ya estaba cerrada." }, { status: 409 });

  if (accion === "aprobar" && b.cerrar_tarea !== false && cerrada.tarea_id) {
    // `.eq("hecho", false)`: si ya la palomearon, no se repiten los avisos.
    const { data: hechas } = await sb.from("proyecto_tareas")
      .update({ hecho: true, completado_at: new Date().toISOString() })
      .eq("id", cerrada.tarea_id as string).eq("hecho", false)
      .select("id, titulo, proyecto_id, visible_cliente");
    const t = hechas?.[0];
    if (t) {
      await efectosDeTareaCompletada(sb, {
        tareaId: t.id as string,
        proyectoId: (t.proyecto_id as string | null) ?? null,
        titulo: t.titulo as string,
        visibleCliente: (t.visible_cliente as boolean | null) ?? null,
        actor,
      });
    }
  }

  return NextResponse.json({ ok: true });
}

/** Manda el correo. Nunca lanza: la corrección ya quedó y el músico la ve en su portal. */
async function enviar(correo: string, d: Parameters<typeof correccionMusicoEmail>[0]): Promise<string | null> {
  try {
    const key = process.env.RESEND_API_KEY;
    if (!key || !correo) return null;
    const { subject, html } = correccionMusicoEmail(d);
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: REMITENTE.acceso, to: [correo], subject, html }),
    });
    return r.ok ? correo : null;
  } catch {
    return null;
  }
}
