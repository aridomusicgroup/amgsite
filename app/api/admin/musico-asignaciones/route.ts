import { NextRequest, NextResponse } from "next/server";
import { getProduccionEmail } from "@/lib/supabase/auth-server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { registrarActividad } from "@/lib/actividad";
import { makeTokenMusico } from "@/lib/musico-auth";
import { asignacionMusicoEmail } from "@/lib/emails";
import { DOMAINS } from "@/lib/site";
import { otrosTemasCon } from "@/lib/instrumento-grabar";
import { asignarGrabador } from "@/lib/musico-asignar";
import { REMITENTE } from "@/lib/correo-marca";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_NOTA = 1000;

/**
 * Asignar a un músico externo la tarea que le toca grabar.
 *
 * Lo puede hacer todo el equipo de producción, no solo los admins: es una
 * decisión de trabajo, no de dinero. (El catálogo de músicos y sus pagos sí son
 * admin — ver /api/admin/musicos.)
 */

// ── GET: quién está asignado a un proyecto ──
export async function GET(req: NextRequest) {
  if (!(await getProduccionEmail())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const proyectoId = new URL(req.url).searchParams.get("proyecto_id");
  if (!proyectoId) return NextResponse.json({ error: "Falta el proyecto." }, { status: 400 });

  const sb = supabaseAdmin();
  const { data, error } = await sb
    .from("musico_asignaciones")
    .select("id, musico_id, tarea_id, instrumento, nota, estado, musicos(nombre, email, portal_activo)")
    .eq("proyecto_id", proyectoId)
    .order("creado_at", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    asignaciones: data ?? [],
    huerfanos: await previosSinPortal(proyectoId, (data ?? []).map((a) => a.musico_id as string)),
  });
}

/**
 * A quién se le mandó un previo de este proyecto y NO lo tiene en su portal.
 *
 * Es la pregunta que nadie podía contestar sin entrar a la base: mandar el
 * previo escribe en `render_jobs` y el portal lee `musico_asignaciones`, así
 * que las dos cosas se pueden desincronizar sin que nada se vea roto. El músico
 * recibe su correo, entra, y encuentra el portal vacío o con lo del proyecto
 * anterior — que es exactamente lo que le pasó a Martín con 4-6 A 9.
 *
 * Devuelve también qué instrumento proponerle, para que arreglarlo sea un clic
 * y no un formulario.
 */
async function previosSinPortal(proyectoId: string, yaAsignados: string[]) {
  try {
    const sb = supabaseAdmin();
    const { data: jobs } = await sb
      .from("render_jobs")
      .select("musico_id, tarea_id, opciones, created_at")
      .eq("proyecto_id", proyectoId)
      .eq("tipo", "musico")
      .not("musico_id", "is", null)
      .order("created_at", { ascending: false });

    // Un músico puede tener varios previos del mismo proyecto (se re-renderiza
    // con otro BPM, se corrige la tonalidad): interesa el más reciente.
    const faltantes = new Map<string, { tareaId: string | null; instrumento: string; enviadoAt: string }>();
    for (const j of jobs ?? []) {
      const id = j.musico_id as string;
      if (yaAsignados.includes(id) || faltantes.has(id)) continue;
      const op = (j.opciones ?? {}) as Record<string, unknown>;
      faltantes.set(id, {
        tareaId: (j.tarea_id as string | null) ?? null,
        instrumento: String(op.instrumento ?? "").trim(),
        enviadoAt: j.created_at as string,
      });
    }
    if (!faltantes.size) return [];

    const ids = [...faltantes.keys()];
    const [{ data: musicos }, { data: tareas }] = await Promise.all([
      sb.from("musicos").select("id, nombre, email, instrumentos, activo, portal_activo").in("id", ids),
      sb.from("proyecto_tareas").select("id, titulo").eq("proyecto_id", proyectoId),
    ]);

    // "Grabar Charchetas" → "Charchetas". Es de donde sale la sugerencia buena:
    // cruza lo que el proyecto pide con lo que ese músico toca.
    const norm = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
    const pedidas = (tareas ?? [])
      .filter((t) => /^grabar\s+/i.test(String(t.titulo)))
      .map((t) => ({ id: t.id as string, inst: String(t.titulo).replace(/^grabar\s+/i, "").trim() }))
      .filter((t) => t.inst);

    return (musicos ?? []).map((m) => {
      const f = faltantes.get(m.id as string)!;
      const suyos = (m.instrumentos as string[] | null) ?? [];
      const cruce = pedidas.find((p) => suyos.some((s) => norm(s) === norm(p.inst)));
      return {
        musicoId: m.id as string,
        nombre: (m.nombre as string) ?? "",
        tieneCorreo: Boolean(String(m.email ?? "").trim()),
        // Sin portal prendido, asignarle es escribir una fila que no va a ver.
        portalActivo: Boolean(m.activo) && Boolean(m.portal_activo),
        enviadoAt: f.enviadoAt,
        // Prioridad: lo que se eligió al mandar el previo → el cruce con las
        // tareas del proyecto → su primer instrumento del catálogo.
        tareaId: f.tareaId ?? cruce?.id ?? null,
        instrumento: f.instrumento || cruce?.inst || suyos[0] || "",
      };
    });
  } catch {
    // Es información de más: si falla, la lista de asignados sigue sirviendo.
    return [];
  }
}

// ── POST: asignar (y opcionalmente mandarle el enlace) ──
export async function POST(req: NextRequest) {
  const actor = await getProduccionEmail();
  if (!actor) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const musicoId = String(b.musico_id || "").trim();
  const proyectoId = String(b.proyecto_id || "").trim();
  const tareaId = b.tarea_id ? String(b.tarea_id).trim() : null;
  const instrumento = String(b.instrumento || "").trim();
  const nota = String(b.nota || "").trim().slice(0, MAX_NOTA) || null;
  const avisar = b.avisar !== false;
  // Sólo en un tema de EP/álbum: también en los demás temas que llevan ese instrumento.
  const enTodos = b.en_todos_los_temas === true;

  if (!musicoId || !proyectoId) return NextResponse.json({ error: "Falta el músico o el proyecto." }, { status: 400 });
  if (!instrumento) return NextResponse.json({ error: "Dile qué instrumento va a grabar." }, { status: 400 });

  const sb = supabaseAdmin();

  // Sin portal no hay a dónde mandarlo: se dice aquí y no cuando el correo
  // rebote, para que quien asigna se entere en el momento.
  const { data: m } = await sb.from("musicos")
    .select("nombre, email, portal_activo, activo")
    .eq("id", musicoId).maybeSingle();
  if (!m) return NextResponse.json({ error: "Ese músico ya no existe." }, { status: 409 });
  if (!m.activo) return NextResponse.json({ error: `${m.nombre} está dado de baja en Ajustes → Músicos.` }, { status: 409 });
  // Sin portal igual se anota en la tarea (quién la graba); sólo no se le
  // avisa ni lo ve en línea — el portal comprueba `portal_activo` al leer.
  const conPortal = Boolean(m.portal_activo);
  const avisarReal = avisar && conPortal;
  if (avisarReal && !String(m.email || "").trim()) {
    return NextResponse.json({ error: `${m.nombre} no tiene correo registrado. Agrégaselo en Ajustes → Músicos.` }, { status: 409 });
  }

  const destino = await destinos(sb, { proyectoId, tareaId, instrumento, musicoId, enTodos });
  if ("error" in destino) return NextResponse.json({ error: destino.error }, { status: 400 });

  const fila = (tarea: string | null) =>
    ({ musico_id: musicoId, proyecto_id: proyectoId, tarea_id: tarea, instrumento, nota, creado_por: actor });
  const { data: creada, error } = await sb.from("musico_asignaciones")
    .insert(fila(tareaId))
    .select("id")
    .single();
  if (error) {
    // El índice único (musico_id, tarea_id) evita asignar dos veces lo mismo.
    const dup = /duplicate key|unique/i.test(error.message);
    const donde = destino.esTema ? "ese tema" : "esa tarea";
    return NextResponse.json(
      { error: dup ? `${m.nombre} ya está asignado a ${donde}.` : error.message },
      { status: dup ? 409 : 500 },
    );
  }

  // Los demás temas, uno por uno: si alguno choca con el índice único (lo
  // asignaron en otra ventana mientras tanto) se salta sin tumbar el resto.
  const temas = [...destino.temas];
  const tareas: (string | null)[] = [tareaId];
  for (const otro of destino.otros) {
    const { error: e } = await sb.from("musico_asignaciones").insert(fila(otro.id));
    if (!e) { temas.push(otro.titulo); tareas.push(otro.id); }
  }

  // A Charly lo graba Diego guerra: donde va Charly, va Diego, sin agregarlo a mano.
  const conGrabador = await asignarGrabador(sb, { proyectoId, tareas, musicoId, instrumento, actor });
  const grabador = conGrabador?.grabador ?? null;

  const { data: proy } = await sb.from("proyectos").select("titulo").eq("id", proyectoId).maybeSingle();
  const tituloProyecto = (proy?.titulo as string) ?? "una producción";

  await registrarActividad(sb, {
    tipo: "musico_asignado",
    titulo: `${m.nombre} va a grabar ${instrumento}`
      + (temas.length > 1 ? ` en ${temas.length} temas` : temas.length === 1 ? ` · ${temas[0]}` : ""),
    actor,
    proyecto_id: proyectoId,
    tarea_id: tareaId,
    meta: { musico: m.nombre, instrumento, ...(temas.length ? { temas } : {}) },
  });

  let avisado: string | null = null;
  if (avisarReal) {
    // Dominio FIJO, nunca el header Origin: este enlace ES la llave del portal,
    // y tomarlo de una cabecera que el que llama controla permitiría desviarlo.
    const enlace = `${DOMAINS.main}/musico/entrar?token=${makeTokenMusico(musicoId, 60 * 24 * 7)}`;
    avisado = await enviar(String(m.email), {
      nombre: String(m.nombre),
      // En un EP, qué canciones: con sólo el nombre del disco no sabe cuál le toca.
      cancion: temas.length ? `${tituloProyecto} · ${temas.join(", ")}` : tituloProyecto,
      instrumento,
      nota,
      enlace,
      teGraba: grabador?.nombre ?? null,
    });
  }

  // Al que graba se le avisa sólo de lo que le cayó nuevo, y con quién va.
  let avisadoGrabador: string | null = null;
  if (avisar && grabador && conGrabador!.nuevas > 0 && grabador.portalActivo && grabador.email) {
    const enlace = `${DOMAINS.main}/musico/entrar?token=${makeTokenMusico(grabador.id, 60 * 24 * 7)}`;
    avisadoGrabador = await enviar(grabador.email, {
      nombre: grabador.nombre,
      cancion: temas.length ? `${tituloProyecto} · ${temas.join(", ")}` : tituloProyecto,
      instrumento,
      nota,
      enlace,
      grabasA: String(m.nombre),
    });
  }

  return NextResponse.json({
    ok: true, id: creada.id, avisado, sinPortal: !conPortal, temas,
    grabador: grabador?.nombre ?? null, avisadoGrabador,
  });
}

/**
 * Dónde queda la asignación.
 *
 * Proyecto normal: la tarea tal cual. Tema de EP/álbum: el tema (la subtarea
 * "Grabar X" no tiene liga con músicos; el instrumento de la asignación es lo
 * que la casa con ella) y, si se pidió, los demás temas que llevan ese
 * instrumento y donde ese músico todavía no está.
 *
 * De paso comprueba que la tarea sea de ESTE proyecto: el id viene del navegador.
 */
async function destinos(
  sb: ReturnType<typeof supabaseAdmin>,
  d: { proyectoId: string; tareaId: string | null; instrumento: string; musicoId: string; enTodos: boolean },
): Promise<{ error: string } | { esTema: boolean; temas: string[]; otros: { id: string; titulo: string }[] }> {
  if (!d.tareaId) return { esTema: false, temas: [], otros: [] };

  const { data: t } = await sb.from("proyecto_tareas")
    .select("id, titulo, es_cancion, proyecto_id").eq("id", d.tareaId).maybeSingle();
  if (!t || t.proyecto_id !== d.proyectoId) return { error: "Esa tarea no es de este proyecto." };
  if (!t.es_cancion) return { esTema: false, temas: [], otros: [] };

  const propio = { esTema: true, temas: [String(t.titulo)] };
  if (!d.enTodos) return { ...propio, otros: [] };

  const { data: temas } = await sb.from("proyecto_tareas")
    .select("id, titulo, es_cancion, orden").eq("proyecto_id", d.proyectoId).eq("es_cancion", true).order("orden");
  const ids = (temas ?? []).map((x) => x.id as string);
  if (!ids.length) return { ...propio, otros: [] };

  const [{ data: subs }, { data: suyas }] = await Promise.all([
    sb.from("proyecto_subtareas").select("tarea_id, titulo").in("tarea_id", ids),
    sb.from("musico_asignaciones").select("musico_id, tarea_id, instrumento")
      .eq("proyecto_id", d.proyectoId).eq("musico_id", d.musicoId),
  ]);
  const conPasos = (temas ?? []).map((x) => ({
    id: x.id as string,
    titulo: String(x.titulo),
    es_cancion: true,
    subtareas: (subs ?? []).filter((s) => s.tarea_id === x.id).map((s) => ({ titulo: String(s.titulo) })),
  }));
  const asignadas = (suyas ?? []).map((a) => ({
    musico_id: a.musico_id as string, tarea_id: a.tarea_id as string | null, instrumento: String(a.instrumento),
  }));
  const otros = otrosTemasCon(conPasos, asignadas, d.tareaId, d.instrumento, d.musicoId)
    .map((x) => ({ id: x.id, titulo: x.titulo }));
  return { ...propio, otros };
}

// ── DELETE: quitar la asignación ──
export async function DELETE(req: NextRequest) {
  const actor = await getProduccionEmail();
  if (!actor) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Falta el id." }, { status: 400 });

  const sb = supabaseAdmin();
  const { error } = await sb.from("musico_asignaciones").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** Manda el correo. Nunca lanza: la asignación ya se guardó y vale por sí sola. */
async function enviar(correo: string, d: {
  nombre: string; cancion: string; instrumento: string; nota: string | null; enlace: string;
  teGraba?: string | null; grabasA?: string | null;
}): Promise<string | null> {
  try {
    const key = process.env.RESEND_API_KEY;
    if (!key) return null;
    const { subject, html } = asignacionMusicoEmail(d);
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: REMITENTE.acceso,
        to: [correo],
        subject,
        html,
      }),
    });
    return r.ok ? correo : null;
  } catch {
    return null;
  }
}
